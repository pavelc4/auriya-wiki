---
title: "Ikhtisar arsitektur"
description: "Pembagian kerja dan status antara daemon, aplikasi manajer, dan CLI Auriya."
---

Auriya 2.2.2 menjalankan daemon Rust sebagai root di Android 13 atau lebih baru. Aplikasi manajer Compose dan `auriyactl` menjadi klien daemon. Modul menyalakannya saat boot, jadi profil otomatis tetap berjalan ketika aplikasi ditutup.

```mermaid
flowchart TD
    accTitle: Komponen runtime Auriya
    accDescr: Aplikasi manajer dan CLI mengirim perintah teks ke soket Unix. Daemon mengevaluasi kebijakan, mengantrekan aksi Binder, dan mengumpulkan telemetri lewat worker blocking.
    app["Manajer Compose"] <--> ipc["Soket Unix dan handler IPC"]
    cli["auriyactl"] <--> ipc
    ipc <--> state["DaemonContext dan CurrentState"]
    events["Event proses, layar, suhu, dan file"] --> engine["Event loop daemon"]
    engine --> policy["Ingest, decide, apply"]
    policy --> fas["FAS dan aksi profil"]
    policy --> actuator["Thread aktuator FIFO"]
    actuator --> binder["Layanan Binder Android"]
    fas --> kernel["Antarmuka kernel"]
    engine --> collector["Worker telemetri blocking"]
    collector --> state
    kernel --> collector
```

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

FAS memerlukan aliran eBPF Kala yang berfungsi. Pembaca FPS dapat memakai listener SurfaceFlinger lalu sysfs sebagai cadangan, jadi munculnya angka FPS belum membuktikan bahwa FAS aktif. Dukungan perangkat dan perilaku vendor menentukan aksi yang benar-benar diterapkan.

Lihat [aliran data](/id/architecture/data-flow/) untuk transport dan pengambilan sampel, [komponen](/id/architecture/components/) untuk lokasi sumber, serta [penjadwalan profil](/id/internals/profile-scheduler/) untuk keputusan kebijakan.
