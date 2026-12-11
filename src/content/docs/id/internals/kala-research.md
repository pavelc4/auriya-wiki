---
title: "Kala"
description: "Probe kernel Kala, resolusi simbol, tracker buffer, API Rust, integrasi Auriya, dan batas pengukurannya."
---

[Kala](https://github.com/pavelc4/kala) mengamati pemanggilan fungsi pada jalur penyerahan buffer grafis Android. Uprobe eBPF mencatat timestamp dan argumen buffer, kemudian tracker Rust mengubah record tersebut menjadi interval. Auriya memakai interval ini untuk pemantauan FPS dan Frame Aware Scheduling (FAS).

Penjelasan ini mengikuti `kala-ebpf` 0.3.0 pada revisi [`7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40`](https://github.com/pavelc4/kala/tree/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40), revisi yang dikunci oleh `Cargo.lock` Auriya. Probe mengukur aktivitas pada fungsi penyerahan buffer milik produsen. Waktu presentasi, tenggat tampilan yang terlewat, dan isi yang benar-benar terlihat di panel membutuhkan bukti presentasi seperti Android FrameTimeline di Perfetto.

## Alur eksekusi dan kepemilikan

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Jalur frame Kala, geser untuk mengikuti seluruh cabang">
  <img class="diagram-light" src="/diagrams/kala-id-light.svg" width="537" height="1968" alt="Kebijakan memasang PID layak melalui worker Kala. Uprobe masuk libgui menulis timestamp dan identitas buffer ke ring BPF; tracker userspace mengembalikan PID dan durasi. Auriya hanya membroadcast durasi ke konsumen FPS/FAS terpisah, lalu memilih aksi profil atau menyusun statistik." />
  <img class="diagram-dark" src="/diagrams/kala-id-dark.svg" width="537" height="1968" alt="Kebijakan memasang PID layak melalui worker Kala. Uprobe masuk libgui menulis timestamp dan identitas buffer ke ring BPF; tracker userspace mengembalikan PID dan durasi. Auriya hanya membroadcast durasi ke konsumen FPS/FAS terpisah, lalu memilih aksi profil atau menyusun statistik." />
  <figcaption>Record kernel, interval userspace, dan keputusan kontrol adalah representasi terpisah. <a href="/diagrams/kala-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/kala-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

```text
Aplikasi memanggil entry point queue-buffer Surface di libgui.so
  -> uprobe per PID: timestamp + argumen 1
  -> ring buffer BPF per PID: FrameRecord
  -> kesiapan mio + FrameTracker
  -> interval penyerahan buffer terpilih: (PID, Duration)
  -> worker auriya-ebpf milik Auriya
  -> broadcast<Duration>
  -> FpsMeter dan FrameSource FAS
```

Kala memiliki dua target build. `ebpf/src/main.rs` adalah program BPF `no_std` yang dijalankan kernel. `kala/src/` adalah library userspace untuk memuat objek, memasang probe, memiliki file descriptor, dan membaca event. Auriya menautkan library tersebut ke daemon. Tidak ada layanan Kala terpisah yang perlu dipasang atau terus dijalankan.

Setiap PID yang dipasang memiliki instance Aya `Ebpf`, pembaca ring, penghitung, dan tracker sendiri. Identitas PID berasal dari kepemilikan ini serta token polling, sehingga record kernel tidak memuat PID. `FrameProbe` menggabungkan sumber per PID itu melalui satu API polling.

## Konstruksi, pemuatan, dan pemasangan

`FrameProbe::new()` membuat `mio::Poll`, koleksi event berkapasitas 1024, map target, dan antrean PID yang siap dibaca. Fungsi ini belum memuat objek BPF atau menguji dukungan pemasangan kernel. Keberhasilan konstruktor hanya menunjukkan bahwa penyiapan polling userspace berhasil.

`attach(pid)` mengerjakan tahap berikutnya:

1. Menolak PID nol atau negatif. Pemasangan ulang PID yang sudah dilacak langsung berhasil tanpa membuat probe tambahan.
2. Memuat `assets/kala-ebpf.bpf.o` yang disematkan. Loader mencoba menaikkan `RLIMIT_MEMLOCK` sekali, lalu membuat map dari objek.
3. Mengambil `kala_frame_probe` dan memanggil `program.load()` milik Aya agar program diperiksa verifier kernel.
4. Mencari kandidat fungsi `Surface`, lalu memasang kandidat pertama yang berhasil dengan `UProbeScope::OneProcess(target_pid)`.
5. Mengambil kepemilikan map `RING_BUF` dan `PROBE_STATS`. Satu pembaca ring dipertahankan selama pemasangan, bukan dibuat ulang setiap menerima event.
6. Mendaftarkan descriptor ring ke poller memakai PID sebagai token. Tracker baru dimasukkan setelah pendaftaran berhasil.

Jika suatu tahap gagal, objek sementara yang dimiliki dilepas. Kasus ini tetap merupakan kegagalan pemasangan walaupun `new()` berhasil. Implementasinya ada di [lib.rs](https://github.com/pavelc4/kala/blob/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40/kala/src/lib.rs), [loader.rs](https://github.com/pavelc4/kala/blob/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40/kala/src/loader.rs), dan [uprobe.rs](https://github.com/pavelc4/kala/blob/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40/kala/src/uprobe.rs).

### Pemilihan fungsi target

Android mengubah overload C++ dan nama simbol termangling antarversi. Kala membaca `/system/lib64/libgui.so` lewat mapping hanya baca dan memindai `.dynsym` serta `.symtab`. Resolver mempertahankan definisi simbol fungsi dengan alamat bukan nol, mengelompokkan metode `android::Surface` yang cocok, mengurutkan kandidat, lalu menghapus nama duplikat. Daftar kandidat default disimpan dengan `OnceLock`.

| Urutan kandidat | Alasannya |
| --- | --- |
| `hook_queueBuffer` dengan argumen window/buffer mentah | Argumen 1 memiliki ABI buffer mentah yang diharapkan |
| Overload `hook_queueBuffer` lain yang diterima | Keluarga entry point yang sama, prioritas lebih rendah |
| `queueBuffer(ANativeWindowBuffer*, ...)` | `this` implisit berada di argumen 0, buffer di argumen 1 |
| `queueBuffer` dengan `sp<GraphicBuffer>` | Mendukung overload lebih baru; representasi argumen berbeda |
| `queueBufferImpl`, lalu `queueBufferInternal` | Entry point implementasi alternatif |
| Overload `queueBuffer` lain yang diterima | Kandidat dengan prioritas lebih rendah |
| Simbol fallback tetap | Ditambahkan jika belum ditemukan secara dinamis |

Resolver menolak akhiran clone compiler dan metode deprecated. Offset file simbol dihitung sebagai `symbol_address - section_address + section_file_offset`. Aya dapat memasang probe pada offset itu; jika tidak tersedia, Kala meminta pemasangan berdasarkan nama simbol. Percobaan yang gagal dilanjutkan ke kandidat berikutnya. Jika semuanya gagal, error terakhir dikembalikan.

Program BPF selalu membaca argumen 1 sebagai `u64`. Program tidak melakukan dereference `GraphicBuffer`, `sp<>`, atau memori piksel. Pada overload yang menggunakan referensi C++, nilai tersebut bisa menunjuk objek argumen, bukan buffer grafis dasarnya. Keberhasilan attach saja belum membuktikan nilainya menjadi identitas frame yang stabil pada setiap ROM. Lihat [resolver.rs](https://github.com/pavelc4/kala/blob/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40/kala/src/resolver.rs).

## Record kernel dan implementasi probe

Kernel dan userspace berbagi susunan berikut:

```rust
#[repr(C)]
pub struct FrameRecord {
    pub ktime_ns: u64,
    pub buffer: u64,
}
```

Payload berukuran 16 byte. `ktime_ns` berasal dari jam monotonik kernel, sedangkan `buffer` adalah nilai argumen 1. Alokasi ring sebesar 64 KiB per target. Metadata dan alignment ring memakai ruang di luar payload, sehingga membagi 65536 dengan 16 akan melebihkan kapasitas event.

Berikut fungsi `emit` asli dari [ebpf/src/main.rs](https://github.com/pavelc4/kala/blob/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40/ebpf/src/main.rs), dengan komentar pengantarnya dihilangkan:

```rust
fn emit(ctx: &ProbeContext) -> Option<()> {
    let Some(buffer) = ctx.arg::<u64>(1) else {
        bump_stat(STAT_ARG_READ_FAILS);
        return None;
    };
    let ktime_ns = unsafe { bpf_ktime_get_ns() };

    let Some(mut slot) = RING_BUF.reserve::<FrameRecord>(0) else {
        bump_stat(STAT_RING_DROPS);
        return None;
    };
    slot.write(FrameRecord { ktime_ns, buffer });
    slot.submit(0);
    bump_stat(STAT_SUBMITTED);
    Some(())
}
```

Pemanggilan helper menghasilkan timestamp, tanpa membaca pointer userspace sembarang. Program mencoba memesan slot ring dan langsung kembali jika ring penuh. Program tidak menunggu daemon mengejar antrean. Tiga penghitung `PerCpuArray<u64>` merekam penyerahan berhasil, kegagalan pemesanan ring, dan kegagalan membaca argumen. Userspace menjumlahkan nilai dari seluruh CPU ketika diagnostik memintanya.

Probe dipasang di awal fungsi. Probe tidak mengambil status kembalian `queueBuffer`, fence acquire/present, penyelesaian GPU, pemilihan compositor, atau scanout panel. Pemanggilan yang tercatat masih bisa gagal setelahnya atau menghasilkan buffer yang tidak pernah ditampilkan.

## Mengubah record menjadi interval

`FrameTracker::pump_counted()` membaca ring sampai menemukan satu interval yang dapat dilaporkan, kehabisan record, atau membaca 1024 record dalam satu panggilan. Fungsi memastikan setiap record memuat setidaknya `size_of::<FrameRecord>()` byte sebelum mendekodenya dengan pembacaan unaligned. Record terpotong dicatat dan dibuang.

[Tracker](https://github.com/pavelc4/kala/blob/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40/kala/src/tracker.rs) menyimpan koleksi datar berisi paling banyak 32 nilai buffer berbeda per PID. Setiap nilai memiliki timestamp terakhir, sampai 144 interval, serta jumlah interval tersebut. Saat koleksi penuh, nilai baru menggantikan entri dengan timestamp paling lama dan menggunakan kembali alokasi riwayatnya.

Untuk buffer yang sudah dikenal, operasi waktunya adalah:

```rust
let prev_ktime_ns = history.last_ktime_ns;
let dt_ns = record.ktime_ns.saturating_sub(prev_ktime_ns);
history.last_ktime_ns = record.ktime_ns;
```

Pengamatan pertama hanya membuat riwayat dan belum menghasilkan interval. Delta nol atau mundur juga tidak menghasilkan interval, walaupun timestamp terakhir sudah diperbarui. Delta positif ditambahkan ke riwayat buffer tersebut; durasi paling lama dilepas jika kapasitas penuh.

Pemilih buffer aktif berikut disalin tanpa komentar penjelasnya:

```rust
fn pick_active_buffer(&self) -> Option<(u64, usize)> {
    let max_len = self
        .per_buffer
        .iter()
        .map(|(_, h)| h.durations.len())
        .max()
        .filter(|&len| len > 0)?;
    self.per_buffer
        .iter()
        .filter(|(_, h)| h.durations.len() == max_len)
        .min_by_key(|(_, h)| h.total_duration)
        .map(|(buffer, _)| (*buffer, max_len))
}
```

Hanya record milik buffer terpilih yang menghasilkan interval terbarunya. Buffer lain tetap memperbarui riwayat. Pemilih mengutamakan riwayat tidak kosong yang paling panjang, lalu memilih jumlah durasi terkecil jika panjangnya sama. Ini merupakan heuristik pelaporan; tracker tidak mengetahui layer aktif compositor atau buffer yang sampai ke layar.

### Contoh hitungan buffer bergantian

Timestamp ini adalah ilustrasi, bukan hasil pengukuran perangkat:

| Waktu panggilan | Buffer | Delta terhadap buffer yang sama |
| --- | --- | --- |
| 0 ms | A | Pengamatan pertama, belum ada |
| 16.67 ms | B | Pengamatan pertama, belum ada |
| 33.34 ms | A | 33.34 ms |
| 50.01 ms | B | 33.34 ms |
| 66.68 ms | A | 33.34 ms |

Panggilan datang setiap 16.67 ms, sementara setiap buffer dipakai kembali setiap 33.34 ms. Interval Kala adalah angka kedua. Kebalikannya menghasilkan sekitar 30 event per detik pada aliran terpilih, walaupun gabungan panggilan memiliki sekitar 60 panggilan per detik. Tracker tidak membaginya dengan jumlah buffer. Pengujian double buffering dan quad buffering memang mengharapkan dua atau empat kali interval panggilan dasar.

Hasil rendah karena itu bisa berasal dari pemakaian ulang buffer, ABI simbol, penyaringan, atau penyerahan yang benar-benar lambat. Menaikkan frekuensi berdasarkan hasil tersebut saja belum membuktikan penyebabnya. Gunakan [diagnostik sumber FPS](/id/internals/fps-detection/) dan trace presentasi ketika membandingkannya dengan penghitung bawaan game.

## Polling, batch, dan API publik

`recv_with_deadline(timeout)` lebih dulu menguras antrean PID yang siap dibaca. Setelah menghasilkan satu durasi, PID dimasukkan kembali ke belakang antrean agar record tersisa bisa dibaca tanpa menunggu edge kesiapan baru. Saat antrean kosong, fungsi menunggu descriptor ring yang dapat dibaca melalui `mio`, mengubah token kesiapan menjadi PID, lalu melanjutkan pembacaan.

Deadline dihitung ketika polling pertama kali diperlukan. Data yang sudah siap bisa langsung dikembalikan. Timeout nol mengizinkan satu polling tanpa menunggu. `EINTR` dicoba ulang dalam sisa batas waktu; error polling lain dicatat dan menghasilkan `None`. Batas 1024 record juga bisa menghentikan drain sebelum ring kernel kosong ketika banyak record tidak dapat dilaporkan. Arti `None` perlu dibaca bersama status pemasangan dan log; nilai itu belum membuktikan aplikasi berhenti menggambar.

| API | Hasilnya |
| --- | --- |
| `recv_with_deadline(Duration)` | Satu `(Pid, Duration)` atau `None` |
| `try_recv()` | Receive dengan timeout nol |
| `recv_with_stats(Duration)` | `FrameEvent` berisi PID, interval, latensi pump, jumlah record, dan penghitung burst |
| `target_info(pid)` | Simbol terpasang, jumlah buffer terlacak, buffer aktif, dan penghitung kernel |
| `kernel_stats(pid)` | Penghitung per target yang dijumlahkan dari seluruh CPU |
| `as_raw_fd()` | Descriptor poller untuk integrasi dengan event loop kesiapan lain |
| `prune_dead_pids()` | Melepas target yang sudah tidak ada berdasarkan `kill(pid, 0)` |
| `detach(pid)` / `detach_all()` | Menghapus target dan melepas sumber daya probe |

`pump_latency_ns` mengukur panggilan pump di userspace. Nilai ini tidak mencakup seluruh perjalanan dari penyerahan buffer aplikasi sampai diterima klien, sehingga tidak boleh disebut sebagai latensi probe menyeluruh.

## Membuat implementasi konsumen

Contoh mandiri ini memakai revisi dependensi yang sama dengan Auriya. Ini contoh proyek terpisah, bukan perintah untuk menambahkan dependensi kedua ke Auriya:

```toml
[package]
name = "kala-reader"
version = "0.1.0"
edition = "2024"

[dependencies]
kala-ebpf = { git = "https://github.com/pavelc4/kala", rev = "7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40" }
```

Program berikut menerima PID, membaca selama sepuluh detik, tetap berjalan setelah timeout receive, mencetak penghitung akhir, lalu melakukan detach secara eksplisit:

```rust
use kala_ebpf::FrameProbe;
use std::time::{Duration, Instant};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let pid: i32 = std::env::args()
        .nth(1)
        .ok_or("usage: kala-reader PID")?
        .parse()?;
    let mut probe = FrameProbe::new()?;
    probe.attach(pid)?;
    eprintln!("symbol: {:?}", probe.attached_symbol(pid));

    let end = Instant::now() + Duration::from_secs(10);
    while Instant::now() < end {
        if let Some((source_pid, dt)) =
            probe.recv_with_deadline(Duration::from_millis(50))
        {
            println!("pid={source_pid} interval_ms={:.3}", dt.as_secs_f64() * 1000.0);
        }
    }

    eprintln!("target: {:?}", probe.target_info(pid)?);
    probe.detach(pid)?;
    Ok(())
}
```

Build untuk `aarch64-linux-android` dengan Android NDK, salin binary ke perangkat root, lalu berikan PID aktif yang menghasilkan grafis. [Panduan build](/id/development/building/) menjelaskan target Android dan linker repositori ini. Kompilasi pada host memeriksa API Rust; pemasangan tetap membutuhkan lingkungan Android dengan library dan dukungan kernel yang sesuai.

Untuk pemeriksaan awal, `kala_ebpf::check_support()` memuat dan memverifikasi objek bawaan, mencoba attach pada proses pemanggil, segera melepasnya, lalu mengembalikan `SupportReport`. `is_supported()` membutuhkan `kernel_bpf_ok` dan `uprobe_attach_ok`. Penemuan simbol dinamis dilaporkan terpisah karena fallback tetap bisa berhasil dipasang. Keberhasilan memasang pada proses sendiri belum membuktikan aplikasi lain akan menghasilkan event yang dapat dipakai.

## Integrasi Kala di Auriya

[`EbpfFrameStream`](https://github.com/pavelc4/auriya/blob/941a546af9e2383993fee3ef8066e2c889d5be6a/src/core/ebpf/stream.rs) membuat poller dan menyalakan thread bernama `auriya-ebpf`. Thread memiliki `FrameProbe`; task Tokio mengirim perintah `Attach` atau `Detach` melalui `std::sync::mpsc` dan menerima hasil lewat channel oneshot Tokio.

Penyiapannya memakai operasi asli berikut:

```rust
let poll = Duration::from_millis(poll_interval_ms.clamp(1, 500));
let mut probe = FrameProbe::new().map_err(|e| anyhow!("kala init: {e}"))?;
```

```rust
let (cmd_tx, cmd_rx) = std_mpsc::channel::<Cmd>();
let (frame_tx, rx) = broadcast::channel(4096);
```

Tanpa target terpasang, worker menunggu di `cmd_rx.recv()`. Dengan target terpasang, worker menguras perintah, lalu memanggil `recv_with_deadline(poll)`. Interval polling konfigurasi adalah waktu tunggu maksimum operasi receive, bukan periode sampling tetap. Event siap dapat dikembalikan lebih cepat. Pemanggil attach/detach menunggu balasan paling lama satu detik; timeout tidak membatalkan perintah yang sudah masuk antrean worker.

Worker mencatat interval pertama tiap PID dan hanya menyiarkan `frametime`. PID asli dibuang pada batas ini:

```rust
let _ = frame_tx.send(frametime);
```

Setiap pelanggan memiliki cursor broadcast sendiri. Pelanggan yang tertinggal dapat kehilangan entri lama dan menerima penanda `Lagged`. Jika beberapa PID terpasang, intervalnya masuk ke channel yang sama tanpa label PID. Konsumen tidak dapat memisahkan event tersebut setelahnya. Pipeline Auriya memiliki pemilihan target dan menyelaraskan pelepasan sebelum pemasangan baru lewat `sync_ebpf_pids` di `src/daemon/pipeline/apply.rs`.

### Pemakaian oleh pemantauan FPS dan FAS

`FpsMeter` mempunyai receiver terpisah dan jendela 30 durasi. Fungsi menerima interval mulai 3 ms sampai di bawah 500 ms, menghitung kebalikan rata-rata durasi, lalu menganggap pembacaan eBPF kedaluwarsa setelah 750 ms tanpa data baru. Setelah itu, sumber dapat beralih ke SurfaceFlinger atau sysfs.

`FrameSource::drain_into_buffer` memakai filter interval yang sama sebelum memasukkan data ke FAS. `FrameSource::attach` hanya menyimpan nama paket; pemasangan probe sebenarnya milik `EbpfFrameStream`. `FrameBuffer` memisahkan riwayat pengukuran dan kontrol. Riwayat kontrol dapat memuat durasi stall sintetis yang dibatasi 500 ms, sementara riwayat pengukuran tidak memuat nilai sintetis itu. Nama `real_frametimes` di sini berarti interval yang diterima; nama tersebut tidak menambahkan bukti presentasi compositor.

FAS membutuhkan buffer yang siap dan target sebelum menghasilkan keputusan frekuensi. Pemanasan buffer memerlukan sedikitnya lima durasi dan 500 ms. Controller juga mempunyai keadaan menunggu tiga detik, timeout frame 100 ms, dan batas FPS kedaluwarsa 750 ms. Alur keputusannya dijelaskan pada [penjadwalan profil](/id/internals/profile-scheduler/).

## Diagnosis kegagalan dan pembersihan

| Pengamatan | Makna dan pemeriksaan berikutnya |
| --- | --- |
| Poller berhasil dibuat, attach gagal | Periksa load/verifier BPF, izin, percobaan kandidat, PID target, dan jalur library |
| `submitted` tetap nol setelah attach | Entry point terpilih mungkin tidak dipanggil PID itu, atau pembacaan argumen gagal |
| `submitted` bertambah, durasi yang keluar sedikit | Pengamatan pertama, delta nol, penekanan buffer tidak aktif, batas record, atau kehilangan di konsumen dapat menjelaskannya |
| `ring_drops` bertambah | Pemesanan ring gagal; record hilang sebelum pelacakan userspace |
| `arg_read_fails` bertambah | Probe kernel gagal mengambil argumen 1; periksa ABI terpilih dan dukungan platform |
| FPS kira-kira terbagi jumlah buffer | Bandingkan interval pemakaian ulang buffer dengan gabungan aliran panggilan |
| eBPF berhenti tetapi FPS tetap muncul | Monitor mungkin memilih SurfaceFlinger atau sysfs |
| Controller FAS tidak ada | Inisialisasi stream bisa gagal sementara fitur daemon lain tetap berjalan |

Target log Kala membedakan `loader`, `resolver`, `uprobe`, `tracker`, dan `probe`. Auriya mencatat simbol pemasangan, interval pertama, kegagalan attach, broadcast yang tertinggal, serta anomali kernel. Mulai dengan `auriyactl doctor`, `auriyactl info`, `auriyactl status`, dan `/data/adb/auriya/daemon.log`; perintah pengumpulannya ada di [debugging](/id/development/debugging/).

Dukungan ring buffer kernel, uprobe, izin, dan kebijakan SELinux semuanya berpengaruh. Versi kernel saja tidak membuktikan ketersediaan karena konfigurasi dan backport vendor berbeda. Kode ini tidak memuat pemeriksaan prasyarat BTF universal, dan keberhasilan konstruktor juga belum membuktikannya.

`detach` menghapus target dan entri PID tertundanya sebelum membatalkan pendaftaran ring. Target tetap terhapus meskipun deregistrasi gagal. Pelepasan probe per PID mencoba meng-unload program dan melepas map serta descriptor. Penghitung hilang bersama sumber daya itu, sehingga Auriya membaca anomali sebelum detach.

Paket yang cocok dengan [blacklist](/id/reference/blacklist/) dikecualikan dari instrumentasi. Perubahan pengamatan ini belum menjamin kompatibilitas dengan pemeriksaan integritas aplikasi. Pengujian host Kala mencakup pemilihan interval, buffer bergantian, timestamp duplikat, batas riwayat, pergantian buffer, serta resolusi simbol. Pemasangan kernel, ABI ROM, dan akurasi presentasi membutuhkan pengujian perangkat.
