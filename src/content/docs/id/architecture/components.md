---
title: "Komponen"
description: "Lokasi sumber dan tanggung jawab komponen runtime Auriya."
---

## Orkestrasi daemon

Biner `auriya` dimulai dari `src/main.rs`. Bagian ini memasang diagnostik dan pencatatan log, memeriksa akses root, mengambil lock instans, memuat konfigurasi, lalu menyalakan Binder dan engine daemon.

| Direktori | Tanggung jawab |
| --- | --- |
| `src/daemon/engine/` | Pembuatan daemon, event loop, reload setelan, status tick, dan publikasi telemetri di latar belakang |
| `src/daemon/pipeline/` | `ingest`, `decide`, `apply`, eksekusi FAS, dan worker aktuator berurutan |
| `src/daemon/context/` | Konteks IPC bersama serta handler profil, daftar game, dan telemetri |
| `src/daemon/model/` | `CurrentState`, `LastState`, `DaemonEvent`, dan konfigurasi startup |
| `src/daemon/ipc/` | Parser perintah teks, listener soket Unix, respons, dan aliran statistik |
| `src/daemon/watcher/` | Pengawas konfigurasi dan pembaruan modul yang disiapkan |
| `src/daemon/diag/` | Pemeriksaan startup, penanganan sinyal, watchdog daemon, dan event diagnostik |

Event loop memiliki `Daemon`. Handler IPC berbagi `DaemonContext` yang menyimpan lock dan referensi ke sebagian status. `CurrentState` menyimpan paket, PID, profil, FPS, dan snapshot perangkat yang dipublikasikan. Ketiganya adalah tipe terpisah dengan masa hidup serta tugas masing-masing.

## Pemrosesan inti

| Direktori | Tanggung jawab |
| --- | --- |
| `src/core/config/` | Skema settings, daftar game, blacklist, serta jalur instalasi |
| `src/core/policy/` | Evaluasi kebijakan dari snapshot sistem |
| `src/core/fas/` | Riwayat frame, pemilihan target, klasifikasi bottleneck, dan keputusan penskalaan |
| `src/core/ebpf/` | Integrasi aliran frame Kala |
| `src/core/fps/` | Pemilihan sumber FPS: eBPF, SurfaceFlinger, lalu sysfs |
| `src/core/profile/` | Pembacaan mode dan penerapan profil |
| `src/core/scaling/` | Aksi penskalaan, kemampuan platform, dan data WALT |
| `src/core/telemetry/` | Pembacaan CPU, GPU, dan baterai |
| `src/core/stats/` | `FpsStats`, `StatsSnapshot`, dan `ApiResponse<T>` |
| `src/core/status/` | Cache status sistem dan dukungan pengawas file |
| `src/core/pid/` | Pelacakan masa hidup PID |
| `src/core/logger/` | Penulisan log, konteks diagnostik, log telemetri, dan laporan DropBox |

Implementasi core saat ini juga memuat integrasi platform. Lihat [ikhtisar arsitektur](/id/architecture/overview/) saat menilai batas antarmodul.

## Adapter platform

`src/platform/binder/` terhubung ke layanan Android lewat `rsbinder`. Process observer menerima event aplikasi aktif; aktuator menangani layar, daya, Wi-Fi, DnD, rotasi, serta aksi sistem lain yang didukung. Ketersediaan Binder dan dukungan transaksi bergantung pada build Android.

`src/platform/cpu/` mengelola topologi, governor, dan batas frekuensi. `src/platform/gpu/` menangani jalur GPU yang didukung. `src/platform/thermal/` membaca sensor suhu dan `sconfig` vendor. `src/platform/vendor/` memuat deteksi SoC, lock vendor, serta tuning WALT/Snapdragon/MediaTek. `src/platform/common/` memuat akses procfs, informasi perangkat, dan tweak sistem bersama.

## Aplikasi manajer dan CLI

`android/app/` adalah aplikasi Compose (`dev.auriya.app`, dengan tambahan `.debug` untuk build debug). Aplikasi ini mengelola layar, HUD mengambang, rekaman, dan preferensi aplikasi. Model Kotlin bersama dan parser TOML ada di `android/app/src/main/kotlin/dev/auriya/shared/`. Dukungan root shell ada di `android/app/src/main/kotlin/dev/auriya/app/data/RootShell.kt`. Gradle hanya menyertakan modul `:app`.

`src/bin/auriyactl.rs` menjadi titik masuk CLI. `src/cli/app/` mendeklarasikan perintah, `executor.rs` menyalurkannya, `commands/` menjalankannya, dan `output/` memformat hasil. Sebagian perintah memakai soket daemon; sebagian lain memeriksa file atau memanggil Binder langsung. Lihat [referensi perintah](/id/reference/commands/).
