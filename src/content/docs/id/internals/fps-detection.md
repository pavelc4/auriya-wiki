---
title: "Deteksi FPS"
description: "Prioritas sumber FPS, batas usia data, dan perbedaan pemantauan dengan FAS."
---

## Prioritas sumber

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Prioritas sumber FPS">
  <img class="diagram-light" src="/diagrams/fps-id-light.svg" width="747" height="1359" alt="Coba interval Kala segar, lalu callback SurfaceFlinger segar, kemudian sysfs. Nilai berhasil dibatasi sesuai layar; sumber hilang menghasilkan tanpa bacaan." />
  <img class="diagram-dark" src="/diagrams/fps-id-dark.svg" width="747" height="1359" alt="Coba interval Kala segar, lalu callback SurfaceFlinger segar, kemudian sysfs. Nilai berhasil dibatasi sesuai layar; sumber hilang menghasilkan tanpa bacaan." />
  <figcaption>Setiap fallback memiliki usia data dan arti sendiri. <a href="/diagrams/fps-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/fps-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

`FpsMeter::read` di `src/core/fps/meter.rs` mencoba eBPF, lalu listener FPS SurfaceFlinger, kemudian sysfs. `FpsSource` mencatat `Ebpf`, `SurfaceFlinger`, atau `Sysfs`. `STATUS` menampilkan sumbernya sebagai teks.

| Sumber | Usia data dan penyaringan |
| --- | --- |
| Kala eBPF | Menyimpan 30 durasi frame; menerima durasi mulai 3 ms sampai di bawah 500 ms; kedaluwarsa setelah 750 ms tanpa frame baru |
| SurfaceFlinger | Menerima callback FPS 0,1 sampai 500; cache kedaluwarsa setelah satu detik |
| Sysfs | Pembaca biasa memakai cache 150 ms; `read_fresh` membaca langsung; parser menerima 0 sampai 500 |

Meter menghitung FPS eBPF dari rata-rata durasi frame dan membatasinya pada batas layar yang diketahui. Antrean broadcast dikosongkan tanpa menunggu event baru. Pembacaan sysfs tetap berupa I/O file sinkron, jadi meter tidak bisa disebut selalu bebas blocking.

### Perubahan interval eBPF menjadi angka FPS

`drain_ebpf` memanggil `try_recv` berulang kali, menambahkan durasi yang diterima ke depan deque, lalu mempertahankan 30 durasi terbaru. Sedikitnya satu durasi yang lolos memperbarui timestamp kesegaran. Error `Lagged` mencatat entri broadcast yang hilang dan melanjutkan pembacaan; channel tertutup menghapus receiver. Meter memakai rata-rata aritmetika durasi, walaupun komentar lama di sumber menyebut jendelanya EMA.

Pernyataan di `sample_ebpf_fps` berikut melakukan konversi:

```rust
let total: Duration = self.frametimes.iter().sum();
let avg_secs = total.as_secs_f64() / self.frametimes.len() as f64;
```

Rate mentah adalah `1 / avg_secs`, setara dengan `count / sum(duration_seconds)`. Ini berbeda dari merata-ratakan kebalikan setiap durasi. Untuk ilustrasi interval 10 ms dan 30 ms, hasilnya `2 / 0.040 = 50`, sementara rata-rata 100 dan 33.33 menghasilkan sekitar 66.67. Hanya perhitungan pertama yang sesuai dengan meter ini.

Rate harus berada antara 0.1 dan 500 sebelum pembatasan layar. Jika selisih dari nilai display paling banyak 0.75 FPS, hasil dibulatkan ke nilai display; selain itu nilainya dibatasi sampai nilai tersebut. Query display dapat mewakili preferensi pengguna atau mode maksimum yang didukung, seperti dijelaskan pada [penanganan display Binder](/id/internals/binder-ipc/#mode-layar-permintaan-refresh-dan-fps). Pembatasan belum membuktikan setiap buffer yang diserahkan benar-benar ditampilkan.

Tracker Kala menghasilkan interval untuk satu nilai buffer terpilih. Buffer grafis yang bergantian dapat menghasilkan interval pemakaian ulang yang mencakup beberapa penyerahan. [Contoh buffer](/id/internals/kala-research/#contoh-hitungan-buffer-bergantian) menjelaskan mengapa kebalikannya dapat menghitung terlalu rendah dibanding aliran penyerahan gabungan.

### Cadangan SurfaceFlinger

Daemon mendaftarkan `IFpsListener` dan memberikan receiver watch-nya kepada meter. Ketika receiver berubah, meter menyalin nilai terbaru dan memberi timestamp pada pembacaan itu. Nilai dipakai kembali sampai satu detik. Channel watch mempertahankan keadaan terbaru, sehingga tidak menyimpan event untuk setiap frame atau setiap callback.

Listener didaftarkan dengan task ID `-1`. Makna global/task bergantung pada platform, dan callback memberikan rate agregat alih-alih distribusi waktu setiap frame. Satu angka itu tidak dapat membentuk kembali 1% low. Layanan hilang, pendaftaran ditolak, atau data kedaluwarsa membuat meter mencoba sysfs.

## Node sysfs

`SysfsFpsReader::detect_sysfs` di `src/core/fps/sysfs.rs` memilih node pertama yang ada, bisa dibaca, dan tidak kosong dengan urutan berikut:

```text
/sys/class/drm/sde-crtc-0/measured_fps
/sys/class/drm/card0/sde-crtc-0/measured_fps
/sys/class/drm/card0/sde_crtc_fps
/sys/class/drm/card0/fbc/fps
/sys/class/graphics/fb0/measured_fps
/sys/class/graphics/fb0/fps
/sys/kernel/debug/mali/fps
/sys/class/misc/mali0/device/fps
```

Parser menerima angka biasa serta format vendor `fps:` / `fps=` yang didukung. Hasil yang gagal dibaca sebagai angka dapat memakai cache sebelumnya. Ketersediaan dan makna node bergantung pada driver layar; angka sysfs belum tentu mewakili distribusi frame per game.

Contoh yang diterima `parse_sysfs_fps` adalah `60.0`, `fps:117.7 duration:1000000`, `FPS=90`, dan `fps: 120`. Ini contoh parser, bukan pembacaan ponsel. Teks kosong, nilai negatif, dan nilai di atas 500 ditolak.

Deteksi memeriksa keberadaan, keterbacaan, serta isi tidak kosong, tetapi tidak mengharuskan parsing FPS berhasil sebelum memilih jalur. Node vendor yang dipilih masih bisa gagal setelahnya. Jika file terbaca tetapi parsing gagal, `read_fresh_at` dapat menggunakan rate sebelumnya tanpa batas usia tambahan. Kegagalan pembacaan file justru menghasilkan tidak ada pembacaan. Fresh berarti pembacaan file dicoba; istilah itu belum menjamin angka driver sudah diperbarui.

## Sampel tick dan statistik

Daemon menyimpan satu hasil `FpsMeter` per tick. Fallback FAS, diagnostik, dan status yang dipublikasikan memakai sampel tersebut bersama. Stream statistik meminta pembacaan sysfs baru secara terpisah sesuai interval klien. Jalur statistik mengutamakan riwayat FAS terukur jika ada, lalu memakai sumber cadangan.

Pembuatan FAS memerlukan inisialisasi aliran eBPF. FPS SurfaceFlinger atau sysfs tetap bisa muncul tanpa controller FAS. Statistik cadangan dengan `frames = 1` mengulang FPS yang sama pada field rata-rata dan low; nilainya tidak mengukur persentil. Lihat [telemetri](/id/reference/stats-api/).

Gunakan `auriyactl status`, `auriyactl get-fps`, dan `auriyactl doctor` untuk memeriksa ketersediaan. Lihat [Kala](/id/internals/kala-research/) untuk integrasi event frame.

## Pemantauan, kontrol, dan perekaman

Sistem memiliki tiga jendela berbeda: perkiraan rate dari 30 durasi meter, riwayat controller FAS, serta sampel telemetri yang direkam aplikasi. Ketiganya menjawab pertanyaan berbeda dan dapat diperbarui dengan cadence berbeda. Interval stream IPC 200 ms mengubah cadence sampling klien; interval itu tidak mengubah target render game atau membuat Kala hanya mengamati setiap 200 ms.

Ketika controller FAS yang sudah ada tidak menerima durasi eBPF baru, controller dapat mengubah FPS cadangan menjadi satu interval melalui `Duration::from_secs_f64(1.0 / fps)` dan memasukkannya ke buffer. Kontrol tetap merespons informasi cadangan, tetapi nilainya berasal dari agregat. Kehadirannya tidak membentuk kembali distribusi frame asli.

Telemetri FAS menguras eBPF secara terpisah dari evaluasi governor. `fps_stats_windowed` memeriksa kesegaran eBPF dan mengumpulkan sampai 180 durasi yang mencakup jendela dibatasi 250 sampai 1000 ms, dengan sedikitnya empat durasi tersedia sebelum berhenti lebih awal. Jendela default adalah 500 ms. Stall sintetis eksplisit hanya masuk riwayat kontrol, sementara interval dari rate cadangan melewati jalur buffer biasa. Riwayat pada perpindahan sumber singkat karena itu bisa memuat nilai dari agregat.

| Gejala | Pemeriksaan |
| --- | --- |
| FPS muncul di luar game terdaftar | Pemantauan dan cadangan compositor/sysfs memiliki cakupan lebih luas daripada FAS game |
| FPS stabil berulang dengan `frames = 1` | Ini representasi rate cadangan, bukan riwayat persentil terukur |
| FPS turun ketika eBPF aktif | Bandingkan simbol Kala dan perulangan buffer dengan sumber sebelumnya |
| FPS hilang setelah jeda | Periksa batas eBPF 750 ms, SurfaceFlinger satu detik, serta ketersediaan sysfs |
| Stream cepat mengulang nilai | Cache sumber, cadence callback, cadence driver, atau pacing game dapat membatasi pembaruan |
| Rekaman aplikasi berbeda dari penghitung game | Bandingkan sumber, jendela agregasi, makna buffer, dan cadence sampel rekaman |

Implementasi terkait: [`meter.rs`](https://github.com/pavelc4/auriya/blob/941a546af9e2383993fee3ef8066e2c889d5be6a/src/core/fps/meter.rs), [`sysfs.rs`](https://github.com/pavelc4/auriya/blob/941a546af9e2383993fee3ef8066e2c889d5be6a/src/core/fps/sysfs.rs), `src/core/fas/controller.rs`, dan `src/daemon/context/telemetry.rs`.
