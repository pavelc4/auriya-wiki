---
title: "Penjadwal profil"
description: "Urutan kebijakan, masuk sesi game, aksi FAS, dan pembersihan."
---

`Daemon::decide` menyusun `SystemSnapshot` dan `PolicyContext`, lalu memanggil `PolicyEngine::evaluate` di `src/core/policy/mod.rs`. `Daemon::apply` menjalankan keputusan tersebut di `src/daemon/pipeline/apply.rs`.

## Urutan keputusan

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Cabang keputusan kebijakan, geser untuk mengikuti seluruh jalur">
  <img class="diagram-light" src="/diagrams/policy-id-light.svg" width="1108" height="2221" alt="Layar mati memilih powersave; foreground kosong memilih pembersihan; battery saver mengecualikan game whitelist. Game sama dengan proses valid memakai FAS atau pemantauan. Game baru dengan PID memasuki profil, sedangkan paket lain mengikuti pembersihan dan default." />
  <img class="diagram-dark" src="/diagrams/policy-id-dark.svg" width="1108" height="2221" alt="Layar mati memilih powersave; foreground kosong memilih pembersihan; battery saver mengecualikan game whitelist. Game sama dengan proses valid memakai FAS atau pemantauan. Game baru dengan PID memasuki profil, sedangkan paket lain mengikuti pembersihan dan default." />
  <figcaption>Cabang mengikuti `PolicyEngine::evaluate`; efek dikerjakan `Daemon::apply`. <a href="/diagrams/policy-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/policy-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

| Kondisi | Keputusan |
| --- | --- |
| Layar mati | `Powersave` |
| Tidak ada paket aktif | `NoForeground` |
| Penghemat baterai aktif dan paket tidak terdaftar | `Powersave` |
| Paket sama, proses valid, terdaftar, FAS aktif dan tersedia | `SameAppFas` |
| Paket sama dan proses valid, tanpa kelayakan FAS | `SameAppMonitor` |
| Paket game baru atau perlu divalidasi ulang dengan PID aktif | `EnterGame` |
| Paket tidak terdaftar, atau game tanpa PID yang bisa dipakai | `NonWhitelisted` |

Layar mati selalu diprioritaskan. Penghemat baterai memiliki pengecualian untuk whitelist. Override aplikasi aktif dipilih pada tahap ingest sebelum kebijakan ini berjalan. Saat layar menyala kembali, paket sebelumnya dianggap kosong agar proses masuk game bisa dijalankan lagi.

## Memasuki game

Mode game default adalah Performance. Jalur apply mengenali powersave, balance, dan fast beserta aliasnya; nilai yang tidak dikenal juga menjadi Performance. Governor game yang kosong memakai governor balance. DnD efektif memerlukan sakelar global dan per game.

Proses masuk membuat status sesi diagnostik, mengunci kontrol vendor yang didukung, menerapkan preset termal, mengatur paket/target FAS, lalu mengantrekan notifikasi game dan mode GameManager. Penerapan profil memakai worker blocking. Perubahan refresh rate, pemasangan eBPF, sakelar Wi-Fi/status bar/touch/daya, getaran, dan rotasi mengikuti konfigurasi serta pemeriksaan dukungannya.

Antrean aktuator memproses perintah Binder yang diterima secara berurutan. Perintah baru bisa dilewati jika antrean penuh. Karena itu, permintaan refresh rate dalam antrean adalah status yang diminta, bukan hasil pembacaan layar yang sudah dikonfirmasi.

## Penyesuaian FAS

Untuk game yang masih aktif dan memenuhi syarat, `run_fas_pipeline` memilih target serta tuning profil saat ini, menyelaraskan probe, lalu menjalankan controller. `BoostGpu`, `BoostCpu`, dan `BoostBalanced` memakai helper profil masing-masing. `Maintain` tidak mengubah penskalaan. `Reduce` mengarah kembali ke profil default runtime.

Controller memakai perhitungan kontrol proporsional di `src/core/fas/compute.rs`; implementasinya belum berupa controller PID lengkap. Helper frekuensi, governor, dan vendor menentukan efek nyata pada perangkat.

### Pemilihan target sebelum controller berjalan

`run_fas_pipeline` di `src/daemon/pipeline/fas.rs` memilih konfigurasi target dengan urutan:

1. Window mengambang/freeform memilih target tunggal 30 FPS, apa pun target game yang dikonfigurasi.
2. Game dengan `target_fps` memakai nilai tunggal atau array tersebut.
3. Tanpa target eksplisit, daemon memakai refresh rate display yang didukung, menghapus nilai di atas batas refresh yang diterapkan. Hasil kosong memakai cadangan 60.

Aturan 30 FPS mengubah target kontrol FAS. Aturan ini bukan instruksi ke engine game yang menjamin pembatasan render 30 FPS. Deteksi window mengambang sendiri memakai [heuristik bounds](/id/internals/binder-ipc/#task-foreground-dan-keadaan-layar).

`FrameBuffer::detect_target_fps` memilih target dari konfigurasi memakai rate jendela panjang. Target tunggal dipertahankan kecuali rate terukur turun di bawah `(target / 2).clamp(15, 30)`. Array memakai nilai pertama yang rate ditambah 3-nya mencakup rate saat ini, atau nilai terbesar jika tidak ada. Ambang rate rendahnya adalah nilai konfigurasi pertama dikurangi 10, dengan minimum 10. Untuk ilustrasi array terurut `[30, 60, 90]`, perkiraan 48 FPS memilih 60 dan 62 FPS masih memilih 60.

Ini memungkinkan pacing game berbeda tanpa selalu memaksakan target tertinggi selama loading. Perubahan target terpilih menghapus riwayat kontrol dan memulai ulang kesiapan; `reset_governor` mempertahankan riwayat telemetri yang diterima.

### Input frame, pemanasan, dan keadaan controller

Sumber frame menguras stream broadcast yang dijelaskan pada [Kala](/id/internals/kala-research/). Durasi yang diterima mulai 3 ms sampai di bawah 500 ms. Tanpa event baru, controller dapat memasukkan satu interval dari FPS cadangan valid. Jika keduanya tidak ada dan sudah 100 ms sejak push nyata terakhir, controller menambahkan durasi kontrol sintetis yang dibatasi 500 ms.

`FrameBuffer` menyimpan sampai `target_fps * 5` durasi, atau `144 * 5` sebelum target dipilih. FPS jendela panjang adalah `count / total_seconds`; jendela pendek memakai durasi terbaru sebanyak satu nilai target. Buffer menjadi siap setelah 500 ms dan sedikitnya lima durasi.

| Keadaan | Masuk dan perilakunya |
| --- | --- |
| `NotWorking` | Buffer/target belum siap, reset, perubahan paket, atau konfigurasi target; menghasilkan `Maintain` kecuali reduksi termal berlaku |
| `Waiting` | Buffer siap dengan target memulai masa tunggu tiga detik |
| `Working` | Pemanggilan controller berikutnya melihat masa tunggu selesai dan mengaktifkan keputusan proporsional |

Waktu diperiksa pada pemanggilan controller, bukan timer hard real-time. Buffer yang baru siap tidak membuat kontrol frekuensi dimulai tepat pada milidetik tersebut. Perpindahan paket menghapus riwayat governor dan keadaan bottleneck sambil mempertahankan telemetri; `reset()` menghapus seluruh keadaan sesi.

### Perhitungan proporsional dan satuannya

Perhitungan murni di [`compute.rs`](https://github.com/pavelc4/auriya/blob/941a546af9e2383993fee3ef8066e2c889d5be6a/src/core/fas/compute.rs) adalah:

```rust
pub fn compute_control_khz(last_frame: Duration, adjusted_target_fps: f64, kp: f64) -> f64 {
    let normalized_ns = last_frame.as_nanos() as f64 * adjusted_target_fps;
    let error_ns = normalized_ns - 1_000_000_000.0;
    error_ns * kp
}
```

Controller menetapkan `adjusted_target_fps = max(target + offset - margin, 1)` dan memakai `kp = 1.5e-4`. Pada target yang disesuaikan, durasi dikali target rate sama dengan satu detik dalam nanodetik, sehingga error nol. Durasi lebih panjang menghasilkan sinyal positif; durasi lebih pendek menghasilkan sinyal negatif. Tidak ada komponen integral terakumulasi atau turunan.

Contoh target 60, margin 2, offset 0, dan interval 25 ms menghasilkan target disesuaikan 58. Nilai normalisasi adalah `25,000,000 * 58 = 1,450,000,000`, sehingga sinyal menjadi `450,000,000 * 0.00015 = 67,500`. Nilai ini melewati ambang positif 50,000. Contoh tersebut menjelaskan rumus, bukan hasil benchmark.

Walaupun bernama `control_khz`, implementasi memakai angka ini untuk memilih aksi diskret. Kode tidak menambahkan tepat 67,500 kHz ke node frekuensi. Menaikkan margin mengurangi target yang disesuaikan dan menurunkan sinyal untuk interval sama; target perhitungan menjadi lebih longgar. Nilai tiap mode berasal dari [settings](/id/reference/settings/).

### Offset utilisasi CPU

`UtilSampler` membaca penghitung CPU agregat `/proc/stat`, menganggap idle ditambah iowait sebagai idle, lalu menghitung waktu sibuk dari selisih counter. Sampel disimpan selama satu detik. Controller menyesuaikan offset FPS berdasarkan utilisasi hasilnya:

| Utilisasi | Operasi offset |
| --- | --- |
| Paling banyak 10% | Reset ke nol |
| Di atas 10% sampai 55% | Kurangi 0.1 |
| Mulai 65% | Tambah 0.1 |
| Di antara 55% dan 65% | Pertahankan offset |

Hasil dibatasi antara -3 dan 0 FPS. Sampler dapat mengembalikan utilisasi cache pada panggilan berulang, dan operasi offset tetap dilakukan pada panggilan controller itu. Ini utilisasi sistem kasar, bukan pengukuran langsung thread render game atau saturasi GPU.

### Heuristik bottleneck dan ambang aksi

`BottleneckDetector` memeriksa sampai 60 durasi kontrol terbaru. Kurang dari tiga durasi menghasilkan `Unknown`. Jika rata-rata durasi memenuhi interval target asli, kelas mentah menjadi `Balanced`. Jika tidak, kode menghitung `CV = population_standard_deviation / mean`. CV di bawah ambang konfigurasi memilih `Gpu`; CV sama atau di atasnya memilih `Cpu`.

Ini heuristik variasi interval. Kode tidak mengukur okupansi shader, counter GPU busy, atau thread CPU kritis. Frame lambat yang stabil bisa memiliki sebab selain saturasi GPU. Durasi stall sintetis juga memengaruhi riwayat kontrol yang dipakai pengelompokan ini.

Kelas pertama langsung menggantikan `Unknown`. Perbedaan berikutnya menambah counter, sedangkan hasil yang kembali ke kelas sekarang meresetnya. Saat counter mencapai `debounce_frames`, kelas mentah saat itu diterima. Counter bertambah per panggilan klasifikasi, bukan setiap interval yang dikuras, dan tidak mengharuskan semua kelas alternatif di antaranya sama.

`decide_action` memakai aturan berikut:

| Kondisi | Aksi |
| --- | --- |
| FPS jendela panjang di bawah target dikurangi 2, atau sinyal di atas 50,000 | Boost sesuai kelas bottleneck |
| Tidak perlu boost dan sinyal di bawah -50,000 | `Reduce` |
| Kedua ambang tidak tercapai | `Maintain` |

Kelas GPU memilih `BoostGpu`; CPU memilih `BoostCpu`; Balanced dan Unknown memilih `BoostBalanced`. Menonaktifkan `dynamic_governor.enabled` melewati klasifikasi dan memakai Balanced. Deteksi kemampuan mengubah boost khusus CPU/GPU yang tidak tersedia menjadi `BoostBalanced`; deteksi berdasarkan keberadaan node belum membuktikan semua penulisan berikutnya berhasil.

### Reduksi termal dan penerapan aksi

Setiap tick controller membaca suhu maksimum yang tersedia lewat `ThermalCollector`. Nilai yang lebih besar secara ketat dari ambang termal aktif menghasilkan `Reduce` sebelum pemeriksaan keadaan Working. Suhu tidak tersedia diwakili nol untuk perbandingan ini, sehingga ketiadaan data belum membuktikan perangkat dingin.

Daemon dapat mengirim hint ADPF yang sesuai jika hint session tersedia. `BoostGpu` memanggil helper boost GPU, `BoostCpu` memakai helper CPU, dan `BoostBalanced` memakai helper performance. Penerapannya dijaga `last.profile_mode`: keadaan yang sudah Performance dapat melewati boost berikutnya. Aksi pada log belum membuktikan penulisan frekuensi baru setiap tick.

`Reduce` memulihkan default runtime saat ini, yang bisa saja Performance atau Fast. Aksi itu tidak selalu menurunkan GPU satu operating point atau memaksakan Powersave. Aksi perangkat serta kegagalan parsial dibahas pada [tweak sistem](/id/internals/system-tweaks/).

## Keluar atau menangguhkan sesi

Pembersihan melepas aksi game, probe, lock vendor, override layar, dan pelacakan proses sesuai keputusan. Saat layar mati, daemon mengirim event keluar game dan mengakhiri sesi diagnostik. Layar yang menyala kembali memicu masuk sesi untuk game aktif. Event loop serta timer dijelaskan di [arsitektur](/id/architecture/overview/).

Pemeriksaan profil mencegah sebagian penulisan berulang, tetapi tick yang stabil tetap bisa membaca file, memublikasikan status, atau menjalankan pekerjaan lain. Profil yang tidak berubah belum berarti I/O atau penggunaan CPU nol.

## Error dan diagnostik

Kegagalan profil dicatat dengan konteks diagnostik. Error tick ditangani tanpa menghentikan event loop, dengan jeda pencatatan 30 detik untuk error identik yang berulang. Lihat [debugging](/id/development/debugging/) untuk diagnostik watchdog, DropBox, dan dukungan perangkat.

Saat mereproduksi masalah, simpan interval sumber, target terpilih, offset, margin, ketersediaan suhu, kelas bottleneck, aksi mentah, fallback kemampuan, serta profil sebelumnya bersama-sama. Satu angka FPS belum cukup untuk mengulang seluruh keputusan. Pengujian kebijakan dan kontrol murni dapat berjalan pada host; penulisan sysfs, efek framework, dan respons termal membutuhkan perangkat.
