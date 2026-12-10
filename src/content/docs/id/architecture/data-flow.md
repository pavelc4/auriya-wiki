---
title: "Aliran data"
description: "Permintaan kontrol, event aplikasi aktif, reload konfigurasi, dan pembacaan telemetri."
---

## Permintaan kontrol

Aplikasi manajer dan CLI terhubung ke `/dev/socket/auriya.sock`. Server menyapa setiap koneksi dengan `OK AURIYA IPC`. Permintaan berupa teks yang diakhiri baris baru, misalnya `STATUS` atau `GET_STATS`. Balasan bergantung pada perintah: teks biasa untuk status dan konfirmasi, JSON untuk data terstruktur.

```mermaid
sequenceDiagram
    accTitle: Satu permintaan statistik
    accDescr: Klien menerima sapaan, mengirim GET_STATS, membaca envelope JSON, lalu menutup koneksi dengan QUIT.
    participant C as Klien
    participant I as Handler IPC
    participant S as Status bersama
    I->>C: OK AURIYA IPC
    C->>I: GET_STATS
    I->>S: Baca status dan statistik frame
    S-->>I: Data penyusun snapshot
    I-->>C: ApiResponse berisi StatsSnapshot
    C->>I: QUIT
    I-->>C: BYE
```

`GET_STATS` menyusun respons dari status CPU/GPU/suhu yang dipublikasikan, data baterai, dan sumber FPS. `STREAM_STATS` membuat kolektor telemetri sendiri dan membaca sesuai interval permintaan. Kedua jalur memiliki jadwal sampel berbeda; menaikkan frekuensi klien tidak mempercepat timer kebijakan daemon.

## Event aplikasi aktif dan kebijakan

`ProcessObserver` menerima callback perpindahan aplikasi aktif dan kematian proses dari Android. `engine/loop.rs` mencari informasi paket/PID, memperbarui `SystemStatusCache`, lalu memicu tick. Pencarian paket yang blocking dijalankan lewat `spawn_blocking`.

Pipeline membaca status daya dan identitas aplikasi, memvalidasi proses paket, mengevaluasi `PolicyEngine`, lalu menerapkan keputusan. Saat masuk game, daemon dapat memasang probe Kala, menerapkan profil, dan mengantrekan aksi Binder yang didukung. Keluarnya PID, perpindahan aplikasi, dan suspensi memicu pembersihan atau keputusan kebijakan baru.

Ada dua jenis event dengan peran terpisah. `ProcessEvent` Binder lewat channel observer. `DaemonEvent` internal membawa `PidExited`, `ForegroundChanged { pid, uid, foreground }`, atau `ModuleUpdate`. Varian foreground tersebut tidak membawa nama paket yang sudah ditemukan.

## Publikasi telemetri

Setiap tick daemon mengosongkan cache sampel FPS-nya. Pemakai pertama membaca `FpsMeter`; pemakai berikutnya memakai hasil yang sama. `publish_telemetry` menulis status sesi saat ini, lalu memulai satu pekerjaan pembacaan perangkat yang blocking jika layar menyala dan pekerjaan sebelumnya sudah selesai. Pekerjaan ini memublikasikan snapshot CPU/GPU/suhu dan dapat menambahkan penggunaan memori GPU proses.

`STREAM_STATS` memakai `TelemetryHub` terpisah, mengambil sampel awal sebelum streaming, dan melewati tick timer yang tertinggal. Loop-nya membaca perangkat secara langsung. Jalur ini berbeda dari worker latar belakang yang memublikasikan telemetri tick daemon.

## Konfigurasi dan penyimpanan

| Data | Jalur di dalam sistem |
| --- | --- |
| Setelan global | Aplikasi atau edit file, `settings.toml`, pengawas konfigurasi, `Daemon::reload_settings` |
| Profil game | Edit aplikasi/file atau mutasi IPC yang didukung, `gamelist.toml`, `Arc<GameList>` bersama, pembaruan whitelist |
| Blacklist | `blacklist.toml` dan penanganan konfigurasinya; lihat [referensi blacklist](/id/reference/blacklist/) |
| Statistik langsung | Status runtime dan kolektor, `StatsSnapshot`, respons JSON lewat soket |
| Rekaman | Aplikasi membaca statistik lalu menyimpan rekaman di penyimpanannya sendiri |

Template repositori ada di `toml/`. Instalasi menyiapkan `/data/adb/.config/auriya/` tanpa menimpa file yang sudah ada. Penyimpanan daftar game menulis file sementara lalu mengganti nama file tersebut. Log dan diagnostik juga memakai disk, jadi transport soket bukan berarti seluruh sistem bebas I/O disk.

Sumber: `src/daemon/engine/loop.rs`, `src/daemon/engine/mod.rs`, `src/daemon/pipeline/`, `src/daemon/context/telemetry.rs`, dan `src/daemon/ipc/handlers.rs`. Lihat [protokol IPC](/id/internals/ipc-protocol/) serta [referensi telemetri](/id/reference/stats-api/) untuk format komunikasi.
