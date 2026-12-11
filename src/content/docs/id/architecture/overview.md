---
title: "Ikhtisar arsitektur"
description: "Pembagian kerja dan status antara daemon, aplikasi manajer, dan CLI Auriya."
---

Auriya 2.2.2 menjalankan daemon Rust sebagai root di Android 13 atau lebih baru. Aplikasi manajer Compose dan `auriyactl` menjadi klien daemon. Modul menyalakannya saat boot, jadi profil otomatis tetap berjalan ketika aplikasi ditutup.

## Ikuti permintaan di dalam sistem

| Pertanyaan | Diagram dan implementasi |
| --- | --- |
| Data apa yang melewati setiap batas proses? | [Peta komunikasi dan payload](/id/architecture/data-flow/#peta-komunikasi) |
| Bagaimana perintah mencapai helper lalu mendapat balasan? | [Urutan permintaan IPC](/id/internals/ipc-protocol/#permintaan-dispatch-dan-balasan) |
| Bagaimana sampel JSON berulang mencapai aplikasi? | [Urutan streaming](/id/internals/ipc-protocol/#pertukaran-stream-dan-penghentian) dan [konsumen telemetri](/id/reference/stats-api/#dari-sensor-ke-ui-dan-rekaman) |
| Bagaimana Android melaporkan game foreground? | [Urutan callback Binder dan actuator](/id/internals/binder-ipc/#callback-menuju-kebijakan-dan-aksi-perangkat) |
| Bagaimana event grafis menjadi keputusan scaling? | [Jalur frame Kala](/id/internals/kala-research/#alur-eksekusi-dan-kepemilikan) dan [cabang kebijakan](/id/internals/profile-scheduler/#urutan-keputusan) |
| Bagaimana settings tersimpan mencapai memori daemon? | [Urutan konfigurasi](/id/getting-started/configuration/#urutan-save-dan-reload) dan [pemilik data](/id/architecture/data-model/#peta-serialisasi-dan-kepemilikan) |
| Siapa memulai daemon dan memeriksa kesiapannya? | [Urutan boot](/id/architecture/module-lifecycle/#urutan-boot-dan-kesiapan) |

## Peta runtime

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Diagram runtime, geser jika diperlukan">
  <img class="diagram-light" src="/diagrams/runtime-id-light.svg" width="424" height="685" alt="Manajer dan CLI terhubung ke socket Unix dan konteks bersama. Event sistem memicu kebijakan daemon, lalu FAS, helper profil, serta worker actuator memanggil layanan Android dan antarmuka kernel." />
  <img class="diagram-dark" src="/diagrams/runtime-id-dark.svg" width="424" height="685" alt="Manajer dan CLI terhubung ke socket Unix dan konteks bersama. Event sistem memicu kebijakan daemon, lalu FAS, helper profil, serta worker actuator memanggil layanan Android dan antarmuka kernel." />
  <figcaption>Kepemilikan runtime dan arah kontrol. <a href="/diagrams/runtime-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/runtime-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

## Pembagian tanggung jawab

| Komponen | Tanggung jawab | Sumber |
| --- | --- | --- |
| Daemon | Pelacakan aplikasi aktif, kebijakan, sesi game, perubahan perangkat, dan IPC | `src/daemon/` |
| Aplikasi manajer | Layar konfigurasi, HUD, rekaman sesi, dan preferensi aplikasi | `android/app/` |
| Paket Shared Kotlin | Model konfigurasi dan parser TOML di dalam modul aplikasi | `android/app/src/main/kotlin/dev/auriya/shared/` |
| CLI | Perintah terminal, pemantauan, dan diagnostik | `src/cli/` |
| Modul root | Instalasi, startup saat boot, dan penghapusan | `module/` |

`src/core/` memuat konfigurasi, kebijakan, pemrosesan frame, telemetri, dan logika profil. `src/platform/` memuat adapter Binder, CPU/GPU, suhu, dan vendor. Beberapa modul core saat ini memanggil helper platform, termasuk penerapan profil dan penyusunan statistik. Pembagian direktori ini menunjukkan tanggung jawab; pemisahan domain murni belum diterapkan di seluruh kode.

## Event loop dan pekerjaan blocking

`src/main.rs` memakai `#[tokio::main]`, yang memilih runtime Tokio multithread. `src/daemon/engine/loop.rs` menjalankan loop utama `tokio::select!`. Setiap tick memanggil `ingest`, `decide`, lalu `apply`. Tahap apply menjalankan FAS saat diminta oleh kebijakan.

Event loop juga bangun saat menerima callback Binder, keluarnya PID, event layar dan suhu, perubahan konfigurasi, pembaruan modul, atau sinyal terminasi.

| Kondisi | Jeda timer |
| --- | --- |
| Game aktif | 500 ms |
| Pemakaian biasa | `daemon.check_interval_ms`, bawaan 2000 ms dan dibatasi minimal 100 ms |
| Layar mati atau penghemat baterai aktif | 2000 ms |

Angka ini adalah jeda timer antariterasi, bukan jaminan periode sampel. Event bisa memicu tick lebih cepat, dan pemrosesan tetap memerlukan waktu.

`publish_telemetry` memperbarui status sesi, lalu menjadwalkan pembacaan CPU/GPU/suhu lewat `spawn_blocking`. Flag atomik membatasi pekerjaan ini menjadi satu pada satu waktu. Tick saat layar mati melewati pembacaan tersebut. FPS dibaca paling banyak sekali per tick daemon dan hasilnya dipakai bersama. Pembaca daftar game berbagi snapshot `Arc<GameList>` sehingga setiap tick tidak perlu menyalin semua entri.

`src/daemon/pipeline/actuator.rs` mengantrekan aksi Binder ke thread khusus. Perintah yang diterima diproses sesuai urutan FIFO. Antrean menampung 64 perintah; jika penuh atau tertutup, perintah baru dilewati dan peringatan dicatat. Masuknya aksi ke antrean belum membuktikan bahwa Android berhasil menerapkannya.

## Profil dan kontrol frame

Mode yang tersedia adalah `powersave`, `balance`, `performance`, dan `fast`. Layar mati selalu memilih powersave. Penghemat baterai memilih powersave untuk aplikasi aktif yang tidak terdaftar; game terdaftar mengikuti kebijakan game. Setelah layar menyala kembali, game aktif melewati proses masuk sesi lagi agar pengaturan game dapat dipulihkan.

Pembuatan FAS membutuhkan penyiapan userspace stream Kala yang berhasil; pemuatan BPF dan pemasangan PID terjadi setelahnya. Controller yang sudah ada dapat memakai FPS cadangan saat eBPF tidak menghasilkan durasi. Meter dapat memakai listener SurfaceFlinger lalu sysfs sebagai cadangan, sehingga angka FPS saja belum membuktikan FAS aktif. Dukungan perangkat dan perilaku vendor menentukan aksi yang benar-benar diterapkan.

## Startup sesuai urutan eksekusi

`src/main.rs` memasang diagnostik panic dan sinyal native sebelum membaca konfigurasi. Kode menginisialisasi tracing dengan filter INFO agar error awal tercatat, memeriksa effective UID 0, mengambil lock file instance, dan memeriksa marker keluar sebelumnya. Kode mencoba `oom_score_adj = -1000`, lalu memuat settings serta daftar game terpasang. Kegagalan konfigurasi yang diteruskan menghentikan startup dan membuat laporan boot error.

Setelah konfigurasi dimuat, daemon menghapus file boot error/socket lama, menerapkan filter log konfigurasi, membuat `DaemonConfig`, lalu memasuki `run_with_config`. Engine mencari mode display, menyiapkan cache/channel, mendaftarkan observer proses/layar/suhu dan pemantau kematian layanan, membuat `Daemon`, menyalakan IPC serta watcher file, lalu menjalankan tick awal sebelum select loop.

Operasi tersebut memiliki jalur kegagalan berbeda. Mode display yang tidak tersedia dapat menghasilkan cache kosong sementara startup berlanjut. Stream frame opsional yang gagal masih dapat menyisakan cadangan FPS serta aksi profil. Kegagalan root atau lock instance mencegah daemon memasuki loop. [Siklus modul](/id/architecture/module-lifecycle/) membahas proses shell yang menjalankan binary ini.

## Satu tick dan keadaan bersama

Pipeline ditulis secara eksplisit di `src/daemon/pipeline/mod.rs`:

```rust
let input = self.ingest();
let decision = self.decide(&input, gamelist);
self.apply(decision, &input, gamelist).await
```

Ingest membaca daya, identitas foreground, serta kandidat proses. Decide mengevaluasi `PolicyEngine` murni memakai pengamatan itu dan sesi sebelumnya. Apply memiliki efek hardware, masuk/keluar sesi, sinkronisasi probe, serta pemanggilan FAS lanjutan. Handler IPC berbagi state dan lock terpilih melalui `DaemonContext`; handler tidak memiliki nilai `Daemon` milik event loop.

Telemetri terpublikasi dapat tertinggal dari perubahan sesi karena pembacaan hardware berjalan sebagai pekerjaan blocking terpisah. Klien karena itu bisa membaca paket baru bersama metrik yang diambil sesaat sebelumnya. Snapshot komunikasi tidak mempunyai satu timestamp akuisisi yang membuat seluruh field serentak.

## Cakupan kegagalan dan pemulihan

| Cakupan kegagalan | Akibat runtime |
| --- | --- |
| Aplikasi ditutup atau HUD berhenti | Daemon modul root dapat terus menerapkan kebijakan otomatis |
| Daemon keluar | Klien kehilangan socket; preferensi dan rekaman aplikasi tersimpan secara terpisah |
| Layanan Binder restart | Penanganan kematian mencoba pendaftaran callback lagi; cadangan khusus sumber dapat berlanjut |
| Probe gagal attach atau tidak menghasilkan data | Riwayat frame bisa tidak ada; periksa sumber cadangan dan keadaan FAS |
| Penulisan node gagal | Sebagian operasi meneruskan error, lainnya mencatat atau mengabaikan; keadaan diminta bukan readback universal |
| Settings berubah | Watcher memuat ulang keadaan live yang didukung; pengaturan konstruksi stream bisa membutuhkan restart |

Tidak ada transaksi atomik yang mencakup layanan Android, seluruh node sysfs, dan penyimpanan aplikasi. Penerapan serta pemulihan parsial mengikuti masing-masing adapter. [Tweak sistem](/id/internals/system-tweaks/), [Binder native](/id/internals/binder-ipc/), dan [telemetri](/id/reference/stats-api/) menjelaskan batasnya.

Lihat [aliran data](/id/architecture/data-flow/) untuk transport dan pengambilan sampel, [komponen](/id/architecture/components/) untuk lokasi sumber, serta [penjadwalan profil](/id/internals/profile-scheduler/) untuk keputusan kebijakan.
