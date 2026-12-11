---
title: "Model data"
description: "Konfigurasi tersimpan, status runtime bersama, event, dan payload telemetri."
---

## Peta serialisasi dan kepemilikan

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Peta pemilik data, geser untuk mengikuti seluruh batas">
  <img class="diagram-light" src="/diagrams/model-id-light.svg" width="894" height="1799" alt="Model konfigurasi Kotlin berbagi TOML dengan settings dan daftar game Rust. Event mengisi daemon yang memublikasikan status bersama. Statistik frame dan bacaan hardware membentuk StatsSnapshot, melewati socket sebagai JSON, lalu mencapai UI atau rekaman milik aplikasi." />
  <img class="diagram-dark" src="/diagrams/model-id-dark.svg" width="894" height="1799" alt="Model konfigurasi Kotlin berbagi TOML dengan settings dan daftar game Rust. Event mengisi daemon yang memublikasikan status bersama. Statistik frame dan bacaan hardware membentuk StatsSnapshot, melewati socket sebagai JSON, lalu mencapai UI atau rekaman milik aplikasi." />
  <figcaption>Konfigurasi TOML, status runtime, JSON komunikasi, dan penyimpanan aplikasi memiliki masa hidup berbeda. <a href="/diagrams/model-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/model-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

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

## Pemilik skema Rust dan Kotlin

Ada dua batas serialisasi. TOML menghubungkan konfigurasi Rust daemon dengan model Kotlin manajer. JSON menghubungkan snapshot runtime Rust dengan `StatsModels.kt`. Field dapat dibaca benar pada satu batas tetapi tidak ada di batas lain; menambahkan kontrol UI saja belum membuat daemon memakai nilainya.

Pengecualian saat ini adalah array FPS: Rust memakai `TargetFpsConfig::Single(u32)` atau `Array(Vec<u32>)`, sedangkan target game Kotlin berupa bilangan nullable. Rewrite manajer dapat membuang array. Default konstruktor FAS global juga berbeda antara Kotlin dan template. Batas kompatibilitas ini dijelaskan pada [settings](/id/reference/settings/) dan [profil game](/id/reference/gamelist/).

Sanitasi konfigurasi menghapus BOM UTF-8 awal dan byte NUL sebelum parsing TOML. `GameList::load` melaporkan parse error, tetapi `load_all_from` saat startup menangkapnya dan memakai daftar kosong. Reload watcher runtime mempertahankan snapshot sebelumnya ketika gagal. File salah format yang sama karena itu dapat berdampak berbeda saat startup dan reload.

## Snapshot, lock, dan notifikasi

Daftar game bersama adalah lock luar yang membungkus `Arc<GameList>`. Pembaca menyalin Arc bagian dalam sambil memegang read lock sebentar. Penulis dapat menerbitkan pengganti sementara pembaca lama tetap memakai snapshot immutable sebelumnya. Ini menghindari read lock selama pekerjaan perangkat, tetapi daftar baru tidak mengganti input tick yang sudah berjalan secara retroaktif.

| Keadaan/channel | Kepemilikan dan kehilangan |
| --- | --- |
| Mpsc proses/internal | Event antrean, beberapa produsen memakai `try_send`; antrean penuh dapat kehilangan notifikasi |
| Mpsc actuator | FIFO untuk aksi diterima; penuh/tertutup membuang perintah baru |
| Watch layar/suhu | Keadaan terakhir dan notifikasi perubahan; pembaruan antara dapat digabung |
| Broadcast Kala | Cursor konsumen mandiri; konsumen lambat dapat tertinggal dan kehilangan durasi lama |
| Lock CurrentState | Nilai terpublikasi bersama, bukan akuisisi seluruh sensor serentak |

`LastState` dan cache adapter sering menjelaskan permintaan/penerapan melalui helper, bukan readback baru. Profil cache yang sama dapat menekan penulisan ulang meskipun proses lain mengubah node setelahnya. Diagnostik vendor-clobber membantu menemukan sebagian kasus ini.

## Entitas tersimpan milik aplikasi

`BenchmarkSample` memuat offset waktu, statistik rate, beban CPU, serta suhu nullable. `BenchmarkSession` menambahkan paket/label/profil, waktu mulai/akhir, jumlah sampel, ringkasan, dan daftar sampelnya. `BenchmarkRepository` menserialisasi sesi ke `benchmark_sessions.json`; pemuatan dapat menghitung ulang ringkasan.

`AppPrefs`, tema, layout/metrik overlay, flag auto-record, cache metadata update, serta preferensi Discord berada di penyimpanan aplikasi. Nilainya tidak otomatis menjadi field `Settings` atau `GameProfile`. Menghapus direktori konfigurasi modul root dan mencopot aplikasi memengaruhi pemilik data berbeda. Lihat [lokasi filesystem](/id/reference/filesystem/) sebelum backup atau penghapusan.
