---
title: "Native Binder IPC"
description: "Adapter layanan Android, callback, aksi berurutan, dan batas kompatibilitas."
---

Daemon memakai `rsbinder` untuk mencari layanan sistem Android, menulis permintaan ke Parcel, dan menerima callback melalui objek Binder native. Channel ini menghubungkan Auriya dengan framework Android dan HAL Stable AIDL. Perintah aplikasi serta CLI memakai [protokol socket Unix](/id/internals/ipc-protocol/) yang terpisah.

Rujukan implementasi halaman ini memakai [Auriya `941a546`](https://github.com/pavelc4/auriya/tree/941a546af9e2383993fee3ef8066e2c889d5be6a/src/platform/binder). Service boot terpasang menjalankan daemon native. Service itu tidak menjalankan companion Java terpisah; dukungan file status lama yang masih ada di sumber memiliki siklus hidup berbeda.

## Callback menuju kebijakan dan aksi perangkat

<figure class="architecture-diagram sequence-diagram" tabindex="0" role="region" aria-label="Urutan callback Binder dan actuator, geser untuk membaca seluruh peserta">
  <img class="diagram-light" src="/diagrams/binder-id-light.svg" width="846" height="1294" alt="Auriya mendaftarkan objek Binder observer yang dipertahankan ke Android. Android mengirim callback PID dan UID; channel event terbatas mencapai engine untuk mencari identitas, mengevaluasi kebijakan, lalu mengantrekan aksi ke worker FIFO terpisah dan transaksi layanan." />
  <img class="diagram-dark" src="/diagrams/binder-id-dark.svg" width="846" height="1294" alt="Auriya mendaftarkan objek Binder observer yang dipertahankan ke Android. Android mengirim callback PID dan UID; channel event terbatas mencapai engine untuk mencari identitas, mengevaluasi kebijakan, lalu mengantrekan aksi ke worker FIFO terpisah dan transaksi layanan." />
  <figcaption>Callback masuk dan permintaan layanan keluar memiliki pemilik berbeda. <a href="/diagrams/binder-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/binder-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

Parcel registrasi membawa referensi objek Binder agar Android dapat mengalamatkan callback. Callback foreground membawa PID, UID, dan boolean; callback native tidak memberikan nama paket. `ProcessEvent` melewati channel di dalam proses, sedangkan `ActuatorCmd` melewati antrean worker terpisah. Keduanya bukan pesan JSON pada socket aplikasi. Hasil transaksi actuator tidak dikirim ke manajer sebagai event penyelesaian per perintah.

## Inisialisasi dan pencarian layanan

`ensure_initialized` di `src/platform/binder/mod.rs` menginisialisasi `rsbinder::ProcessState` pada Android. Panggilan keluar biasa membutuhkan state proses ini. Layanan yang memanggil balik Auriya juga membutuhkan thread pool Binder penerima:

```rust
pub fn ensure_thread_pool_started() -> bool {
    if !ensure_initialized() {
        return false;
    }
    #[cfg(target_os = "android")]
    {
        if let Err(e) = rsbinder::ProcessState::try_start_thread_pool() {
            tracing::warn!(
                target: "auriya::binder",
                "Failed to start Binder thread pool: {:?}",
                e
            );
            return false;
        }
    }
    true
}
```

`BinderClient::new()` mencoba `rsbinder::hub::default()`, yang menyediakan akses ke service manager. Hasil disimpan di field `connected` dan atomik `BINDER_HEALTHY` untuk seluruh proses. Keduanya merupakan indikator koneksi yang disimpan. Pembacaan kartu status UI tidak otomatis memverifikasi ulang semua layanan dan transaksi.

Pencarian seperti `rsbinder::hub::check_service("activity")` menghasilkan handle Binder opsional. `as_proxy()` menyediakan antarmuka transaksi remote. Layanan tidak ada, proxy tidak tersedia, serialisasi gagal, transaksi ditolak, dan balasan tidak valid merupakan titik kegagalan berbeda. Root tidak membuat layanan yang hilang atau susunan Parcel yang tidak cocok menjadi dapat dipakai.

## Parcel keluar dan nomor transaksi

Adapter umumnya memanggil `proxy.prepare_transact(true)`, menulis argumen sesuai urutan antarmuka, lalu mengirim nomor transaksi. Balasan sinkron biasanya diawali kode exception, dilanjutkan nilai kembalian atau penanda keberadaan Parcelable. Setiap adapter menerapkan pembacaan dan pemeriksaannya sendiri.

Contohnya, adapter DnD menulis `setInterruptionFilter(String pkg, int filter, boolean fromUser)` sebagai berikut. Pernyataan ini berasal dari `actuators/dnd.rs`; komentar argumen terakhir dihilangkan:

```rust
let mut data = proxy.prepare_transact(true)?;
data.write(&"com.android.shell".to_string())?;
data.write(&(mode as i32))?;
data.write(&true)?;
```

Adapter hanya mengirim transaksi 94 jika `ro.build.version.sdk >= 37`. Pada SDK lain, jalur Binder langsung mengembalikan error karena nomor transaksi belum dipatok untuk versi itu. Fungsi publik `apply_dnd` kemudian menjalankan cadangan shell. Nomor transaksi pada implementasi ini merupakan konstanta khusus layanan, bukan API publik yang portabel ke semua versi Android.

String descriptor yang sama bisa tetap dipakai setelah antarmuka berubah. Descriptor cocok memverifikasi nama antarmuka, sedangkan keberhasilan decoding dan pembacaan balik perangkat memberikan bukti lebih kuat tentang suatu operasi.

## Mendaftarkan process observer

`ProcessObserver::register_with_shutdown` menyalakan thread pool dan mencoba mendaftarkan `IProcessObserver` pada layanan `activity`. Jika inisialisasi sendiri gagal, fungsi mengembalikan error. Jika inisialisasi berhasil tetapi pendaftaran native tidak tersedia, fungsi menyalakan observer cadangan yang dijelaskan di bawah.

Urutan pendaftarannya adalah:

1. Membaca `ro.build.version.sdk`, memakai 34 jika properti tidak tersedia atau gagal diurai.
2. Membuat `ProcessObserverStub` berisi pengirim event Tokio dan susunan callback berdasarkan SDK.
3. Membungkusnya dalam `rsbinder::Binder::new(stub)` dan mengambil referensi `SIBinder`.
4. Menulis referensi Binder ke Parcel keluar, kemudian mengirim transaksi 13 `IActivityManager.registerProcessObserver`.
5. Menolak error serialisasi/transaksi atau balasan yang ada dengan kode exception bukan nol. Implementasi saat ini menerima balasan yang tidak ada.
6. Menyimpan referensi kuat dalam `REGISTERED_PROCESS_OBSERVER`, sebuah `OnceLock` untuk seluruh proses.

Payload keluar berisi referensi objek Binder, sehingga `system_server` mempunyai tujuan callback. Payload tidak memuat alamat socket atau salinan serialisasi struct Rust. Referensi kuat yang dipertahankan menjaga objek callback tetap hidup untuk dispatch masuk.

### Dispatch callback dan susunan event

`ProcessObserverStub` mengimplementasikan `rsbinder::Remotable` dengan descriptor `android.app.IProcessObserver`. Pemetaan transaksi aslinya adalah:

```rust
let (fg_act_code, fg_svc_code, died_code) = if self.has_process_started {
    (2, 3, 4)
} else {
    (1, 2, 3)
};
```

| Callback | SDK di bawah 34 | SDK 34 dan setelahnya | Payload |
| --- | --- | --- | --- |
| `onProcessStarted` | Tidak ditangani sebagai callback terpisah | 1, diabaikan dengan hasil sukses | Tidak dipakai Auriya |
| `onForegroundActivitiesChanged` | 1 | 2 | PID, UID, boolean foreground |
| `onForegroundServicesChanged` | 2 | 3 | PID, UID, bit tipe layanan |
| `onProcessDied` | 3 | 4 | PID, UID |

Cabang aktivitas foreground membaca nilai sesuai urutan itu dan menghasilkan `ProcessEvent` dengan `pkg: None`. Callback layanan mengubah bit tipe layanan bukan nol menjadi `foreground: true`, tetapi engine utama tidak memperlakukan tipe event tersebut sebagai perpindahan aktivitas foreground biasa. Nomor transaksi lain mengembalikan `UnknownTransaction`, sehingga dispatch umum rsbinder dapat menjawab operasi protokol seperti permintaan descriptor.

Callback dan metode pembantu memakai `try_send`, sehingga thread Binder tidak menunggu konsumen event daemon. Engine membuat channel proses berkapasitas 32 event. Channel penuh atau tertutup dapat membuang event; keberhasilan pendaftaran native belum menjamin setiap perpindahan aplikasi terkirim.

### Dari callback ke evaluasi profil

Loop utama di `src/daemon/engine/loop.rs` menerima `ProcessEvent`. Saat aplikasi masuk foreground, engine mencari paket dari nilai yang sudah diberikan, identitas proses `/proc`, atau cadangan query foreground. Pekerjaan yang dapat memblokir berjalan lewat `spawn_blocking`. Proses sistem yang tidak seharusnya menentukan profil game disaring.

Engine menyimpan paket/PID/UID hasilnya ke `SystemStatusCache`, lalu memanggil `daemon.tick()`. Callback keluar foreground hanya mencari pengganti jika PID callback cocok dengan PID yang sebelumnya dilacak. Event kematian proses langsung memicu tick jika PID cocok. [Deteksi game](/id/internals/game-detection/) menjelaskan bagaimana identitas itu menjadi kecocokan whitelist dan sesi terlacak.

## Cadangan pendaftaran dan pemulihan

Jika pendaftaran observer native gagal, task cadangan menunggu 1500 ms di antara query foreground. Setiap query berjalan lewat `spawn_blocking` dan memakai `query_current_foreground`. Event hanya dikirim ketika hash paket berubah atau PID yang diketahui berubah. Event cadangan berisi `pkg: Some(package)`, UID 0, dan PID 0 jika PID tidak ditemukan.

Task polling memantau receiver shutdown `watch`. Cadangan ini khusus pengamatan foreground; jalur tersebut tidak membuat pendaftaran callback suhu, layar, atau FPS otomatis berhasil. Daemon juga tetap memiliki tick periodik, sehingga seluruh sistem tidak dapat disebut bebas polling.

Engine memantau kematian layanan `activity` dan `SurfaceFlingerAIDL`. Death recipient memberi sinyal ke Tokio `Notify`; engine menunggu 500 ms, lalu menjalankan pendaftaran ulang observer/listener FPS serta pemantauan kematian lewat `spawn_blocking`. Engine mencatat `BINDER_SERVER_DIED` dan mengevaluasi pipeline lagi. Pendaftaran ulang adalah upaya pemulihan, dengan error dan penyimpanan callback untuk seluruh proses tetap mengikuti perilaku implementasi.

`verify_service_descriptors` memeriksa layanan framework serta nama HAL power, thermal, dan memtrack. Hasilnya membedakan layanan tidak tersedia, pembacaan descriptor gagal, dan descriptor tidak cocok. Pemeriksaan awal menghasilkan `BINDER_TX_MISMATCH` untuk antarmuka tersedia yang tidak cocok. Nama yang cocok belum memvalidasi semua transaksi tetap atau offset Parcelable.

## Adapter layanan

| Adapter | Peran |
| --- | --- |
| `observer.rs` | Callback aktivitas foreground dan siklus hidup proses |
| `actuators/display.rs` dan `surfaceflinger.rs` | Mode layar, permintaan refresh rate, event layar, dan listener FPS |
| `actuators/dnd.rs` | Filter interupsi notifikasi |
| `actuators/power.rs` dan `power_hal.rs` | Penghemat baterai, mode daya, boost, dan hint session |
| `actuators/thermal_hal.rs` | Pembacaan serta callback termal Stable AIDL |
| `actuators/memtrack.rs` | Memori GPU per proses jika tersedia |
| `actuators/game.rs` | Permintaan mode GameManager dan skala resolusi |
| `actuators/wifi.rs` | Lock Wi-Fi latensi rendah |
| `actuators/window.rs` | Operasi rotasi dan skala animasi |
| `actuators/statusbar.rs`, `touch.rs`, `vibrator.rs` | Kontrol status bar, sentuhan, dan getaran yang didukung |
| `actuators/toast.rs` dan `broadcast.rs` | Toast serta notifikasi aplikasi lewat intent |

Jalur tersebut relatif terhadap `src/platform/binder/`. Layanan HAL Stable AIDL dicari dengan nama seperti `android.hardware.thermal.IThermal/default`, sementara adapter framework memakai nama seperti `notification` atau `display`. Ketersediaannya bergantung pada ROM dan generasi HAL. Setiap adapter menentukan cadangannya sendiri; tidak ada mekanisme bersama yang membuat seluruh operasi tidak didukung menjadi berfungsi.

### Task foreground dan keadaan layar

`BinderClient::get_foreground_task` memanggil transaksi 30 `activity_task`. Fungsi menolak balasan di bawah `0x28` byte, memeriksa exception dan penanda keberadaan, membaca bounds pada offset `0x08`, lalu mencoba ComponentName di offset `0x24`. Fungsi mengambil paket dan mencari PID secara terpisah lewat procfs. Pembacaan manual ini mempunyai asumsi susunan data platform.

Heuristik window mengambang menghasilkan true jika left/top melebihi 20 piksel, atau bounds bukan nol mempunyai dimensi kecil di bawah 700 atau dimensi besar di bawah 1400. Ambang ini bersifat heuristik dan dapat salah mengelompokkan ukuran layar yang tidak biasa. Hasilnya bukan enum windowing mode resmi Android.

`is_screen_interactive` lebih dulu membaca DPMS DRM dan kecerahan backlight. Panel utama off/standby/suspend atau kecerahan nol menunjukkan tidur. Jika tidak ada node yang dapat dipakai, implementasi menganggap layar terjaga, termasuk ketika layanan power tidak tersedia. Nama metode ini tidak berarti setiap pemanggilan membaca `IPowerManager.isInteractive`.

### Mode layar, permintaan refresh, dan FPS

Adapter display memanggil transaksi 1 `getDisplayInfo`, lalu memindai Parcel dengan langkah empat byte untuk tuple width/height/FPS/vsync yang masuk akal. Jika tidak ada mode ditemukan, fungsi mencoba query mode SurfaceFlinger. ID hasil pemindaian diberikan secara lokal; pemindaian merupakan heuristik kompatibilitas, bukan decoding Parcelable lengkap.

Pendaftaran `IDisplayManagerCallback` memakai transaksi 4; transaksi callback 1 membawa ID layar dan event. Event display 0 membatalkan cache refresh dan memperbarui channel watch Tokio. Event loop kemudian membatalkan cache daya dan menjalankan tick.

Penerapan refresh rate mencoba transaksi 45 DisplayManager, lalu menyelaraskan `peak_refresh_rate` dan `min_refresh_rate` melalui perintah settings Android. Override pertama mengambil nilai settings sebelumnya. Permintaan nol menghapus preferred mode dan memulihkan nilai yang disimpan, atau menghapus key jika sebelumnya tidak ada. Error Binder dari `set_binder_display_mode` diabaikan di lokasi panggilan tersebut, dan fungsi menyimpan rate yang diminta. Hasil sukses saja belum merupakan pembacaan balik hardware.

Query refresh memakai transaksi 47 untuk mode pilihan pengguna. Pada mode otomatis, fungsi dapat memakai refresh maksimum yang didukung, dengan cadangan 60 Hz di Android. Nilai cache selama 500 ms karena itu dapat mewakili preferensi atau batas, bukan scanout panel pada saat itu.

`SurfaceFlingerFpsHandle` mendaftarkan `IFpsListener` melalui transaksi 44/45 untuk tambah/hapus. Auriya memakai task ID `-1`, yang makna global/semua task-nya bergantung pada dukungan layanan. Transaksi callback 1 membawa float FPS. Stub menerima nilai finite antara 0.1 dan 500, menambahkan timestamp, lalu memperbarui channel watch. Pelepasan handle mencoba menghapus listener. Lihat [deteksi FPS](/id/internals/fps-detection/) untuk kesegaran dan prioritas sumber.

### DnD dan aksi perangkat lainnya

`DndMode::All` adalah filter 1; `Priority` adalah filter 2. Setelah Binder langsung gagal, `apply_dnd` menjalankan `cmd notification set_dnd` dan `settings put global zen_mode`. Fungsi mencatat hasil perintah bukan nol tetapi tetap mengembalikan `Ok(())` pada jalur cadangan itu. Periksa kebijakan notifikasi sebenarnya pada perangkat ketika hasilnya berbeda.

Wi-Fi memakai token Binder yang dipertahankan untuk kepemilikan lock. PowerHAL menyediakan mode/boost yang didukung serta hint session ADPF. ThermalHAL dapat menyediakan suhu dan pembaruan severity; sysfs tetap menjadi sumber suhu lain. Memtrack mengembalikan pencatatan GPU per proses jika tersedia. Operasi GameManager, touch, status bar, rotasi, getaran, toast, serta broadcast memiliki batas izin, versi, dan vendor masing-masing. Keberadaan adapter di sumber belum berarti fiturnya aktif pada semua perangkat.

## Eksekusi actuator berurutan

Pipeline memasukkan operasi perangkat lambat lewat `ActuatorWorker` di `src/daemon/pipeline/actuator.rs`. Thread khusus `auriya-actuator` menjalankan perintah yang diterima sesuai FIFO. Ini memisahkan panggilan Binder yang memblokir dan proses shell cadangan dari penanganan permintaan Tokio.

Metode pengirimannya adalah:

```rust
pub fn send(&self, cmd: ActuatorCmd) {
    if let Err(e) = self.tx.try_send(cmd) {
        tracing::warn!(
            target: "auriya::daemon",
            "Actuator queue saturated or closed, dropping command: {:?}",
            e
        );
    }
}
```

Antrean menampung 64 perintah. Antrean penuh atau tertutup membuang perintah baru, dan `send` tidak mengembalikan acknowledgement. Sebagian cache pipeline menyimpan keadaan yang diminta saat mengantrekannya. FIFO menjelaskan urutan pekerjaan yang diterima, sedangkan keberhasilan penerapan membutuhkan hasil adapter atau pembacaan balik perangkat. Error DnD dan refresh yang dikembalikan adapter menghasilkan `APPLY_ERR`; beberapa hasil actuator lain sengaja diabaikan oleh worker.

## Memeriksa kompatibilitas

Gunakan `auriyactl binder probe`, `binder display`, `binder thermal`, dan `binder memtrack` untuk pembacaan yang tersedia. `auriyactl doctor` memeriksa layanan, sementara `doctor --hw-dump` mengumpulkan laporan perangkat lebih luas. Periksa diagnostik `BINDER_TX_MISMATCH`, `BINDER_SERVER_DIED`, dan `APPLY_ERR` saat permintaan gagal.

Pemakaian Binder saja belum membuktikan perbaikan latensi, memori, baterai, atau jaringan. Uji operasi terkait pada perangkat dan bandingkan hasil pengukuran saat menilai performa.

Saat menambahkan adapter, verifikasi descriptor layanan, transaksi sesuai SDK, urutan argumen, susunan balasan, dan jalur pemulihan terhadap platform target. Hindari pekerjaan yang memblokir dalam callback, pertahankan umur callback/token secara eksplisit, dan tentukan hasil ketika layanan tidak ada atau operasi ditolak. Mock host dapat memvalidasi logika dispatch serta pembantu parsing; mock tidak menjalankan driver Binder Android atau layanan vendor.
