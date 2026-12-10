---
title: "Model data"
description: "Konfigurasi tersimpan, status runtime bersama, event, dan payload telemetri."
---

## Konfigurasi tersimpan

Konfigurasi daemon disimpan sebagai file TOML di `/data/adb/.config/auriya/`. Template repositori ada di `toml/`. Aplikasi juga memiliki penyimpanan preferensi dan rekamannya sendiri.

| Entitas | Definisi Rust | Kegunaan |
| --- | --- | --- |
| `Settings` | `src/core/config/settings.rs` | Setelan global daemon, FAS, WALT, batas frekuensi, suhu, dan rotasi |
| `GameList` dan `GameProfile` | `src/core/config/gamelist.rs` | Profil serta fitur game per paket |
| Konfigurasi blacklist | `src/core/config/blacklist.rs` | Paket yang dikecualikan oleh penanganan blacklist |

`Settings` memuat `daemon`, `cpu`, `dnd`, `fas`, `dynamic_governor`, `ceiling`, `thermal`, `window`, `walt`, dan `modes`. Bagian yang tidak ditulis memiliki default serde. Kesalahan format settings dicatat lalu dipulihkan dengan `Settings::default()`. Field yang hilang di dalam bagian yang sudah ditulis tetap bisa memicu pemulihan tersebut.

`GameProfile` mewajibkan `package`, `cpu_governor`, dan `enable_dnd`. Nilai opsional mencakup `target_fps` (satu bilangan atau array), `refresh_rate`, `mode`, dan `thermal_preset`. Sakelar boolean meliputi `wifi_lock`, `statusbar_lock`, `touch_boost`, `power_hal`, `silence_vibrator`, dan `freeze_rotation`. Skema tidak memiliki field `ceiling` per game.

Tipe konfigurasi Rust, template, serta model Kotlin dan `TomlParser.kt` harus selaras. Field yang tidak dikenal Rust tidak ditolak. Parser aplikasi juga bisa kehilangan field yang tidak dikenalnya ketika menulis ulang file. Lihat [settings](/id/reference/settings/) dan [profil game](/id/reference/gamelist/) sebelum menambah kunci.

## Status runtime

| Tipe | Lokasi | Peran |
| --- | --- | --- |
| `Daemon` | `src/daemon/engine/mod.rs` | Memiliki engine, status penerapan terakhir, controller, dan worker |
| `DaemonContext` | `src/daemon/context/mod.rs` | Handle IPC bersama, lock profil, referensi daftar game, dan kontrol runtime |
| `CurrentState` | `src/daemon/model/state.rs` | Paket/PID, status daya, profil, sumber FPS, dan snapshot perangkat yang dipublikasikan |
| `LastState` | `src/daemon/model/state.rs` | Paket, PID, profil, dan status termal yang diterapkan sebelumnya |
| `PipelineInput` | `src/daemon/pipeline/mod.rs` | Daya, paket aktif, kandidat proses, validitas PID, dan status jendela mengambang |

Daftar game dibagikan sebagai `Arc<RwLock<Arc<GameList>>>`. Setiap tick mengambil snapshot `Arc`; mutasi dapat memublikasikan daftar baru sementara pembaca masih memegang snapshot lama.

## Event

Event observer Binder dan event daemon memakai channel terpisah. `DaemonEvent`, yang didefinisikan di `src/daemon/model/event.rs`, memiliki varian berikut:

| Varian | Payload | Arti |
| --- | --- | --- |
| `PidExited` | PID `i32` | Proses yang dilacak sudah keluar |
| `ForegroundChanged` | `pid: i32`, `uid: i32`, `foreground: bool` | Perpindahan aplikasi perlu dievaluasi |
| `ModuleUpdate` | Tanpa payload | Berhenti secara bersih untuk pembaruan modul yang disiapkan |

Channel event internal menampung 16 pesan. Channel observer Binder yang dibuat di `engine/loop.rs` menampung 32. `ActuatorCmd` memakai antrean terpisah berkapasitas 64 perintah untuk aksi berurutan.

## Payload telemetri

`StatsSnapshot` di `src/core/stats/snapshot.rs` memuat `fps`, `thermal`, `battery`, `cpu`, `gpu`, `session`, `daemon`, `binder`, `system`, dan `walt` opsional. Permintaan statistik membungkusnya dalam `ApiResponse<StatsSnapshot>`. Perintah IPC lain dapat mengembalikan teks biasa.

`session.active` berarti ada paket di latar depan yang sedang dipantau. `session.is_game` menandai sesi game yang terdaftar. Logika rekaman dan kehadiran game perlu membedakan keduanya. `fps` bisa tidak tersedia, atau berisi pembacaan cadangan dengan satu sampel tanpa distribusi frame yang benar-benar terukur. Lihat [referensi telemetri](/id/reference/stats-api/).
