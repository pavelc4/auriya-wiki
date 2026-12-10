---
title: "Protokol telemetri"
description: "Transport statistik, nama field, jadwal sampel, dan batas penafsiran data."
---

`GET_STATS` dan `STREAM_STATS` mengembalikan JSON `ApiResponse<StatsSnapshot>` lewat `/dev/socket/auriya.sock`. Koneksi juga membawa sapaan serta penanda stream dalam teks biasa. Klien perlu membedakan baris tersebut dari JSON. Perintah IPC lain dapat mengembalikan teks biasa atau array JSON.

## Transport

| Permintaan | Perilaku |
| --- | --- |
| `GET_STATS` | Satu baris JSON; jendela FPS default 500 ms |
| `STREAM_STATS` | Aliran dengan interval default 1000 ms |
| `STREAM_STATS <ms>` | Interval dibatasi 200 sampai 5000 ms; input tidak valid memakai 1000 ms |
| `STOP` atau `QUIT` saat streaming | Mengirim `STREAM_STOPPED` lalu keluar dari loop stream |

Server mengirim `OK AURIYA IPC` saat koneksi dibuka dan `STREAM_START` sebelum streaming. Putusnya koneksi atau ditutupnya input juga menghentikan aliran. Untuk satu permintaan dari root shell:

```sh
printf 'GET_STATS\nQUIT\n' | nc -U /dev/socket/auriya.sock
```

Output berisi sapaan, respons JSON, dan `BYE`. Baca baris yang diawali `{` sebagai JSON. Envelope sukses memiliki `status: "ok"` dan objek `data`.

## Field snapshot

| Grup | Field |
| --- | --- |
| `fps` | Nullable; `avg`, `peak`, `low_1pct`, `low_01pct`, `std_dev_ms`, `jank`, `frames` |
| `thermal` | `cpu_c`, `gpu_c`, `battery_c`, `sconfig_supported` |
| `battery` | `pct`, `current_ma`, `voltage_v`, `status`, `health` |
| `cpu` | Nullable; `load_pct`, `cores`, `available_governors` opsional jika tidak kosong |
| `cpu.cores[]` | `id`, `khz`, `gov`, `cluster`, `online`, `load_pct` |
| `gpu` | Nullable; `mhz`, `load_pct`, `vendor`, `mem_mb` opsional |
| `session` | `pkg`, `profile`, `active`, `is_game` |
| `daemon` | `version`, `protocol_version`, `pid`, `rss_mb`, `uptime_secs`, `active_profile`, `version_code`, `commit`, `arch`, `mod_updated_secs` |
| `binder` | `operational`, `screen_interactive`, `is_floating`, `wifi_low_latency`, `statusbar_locked`, `dnd_mode`, `refresh_rate_hz` |
| `system` | Nullable; `uptime_secs`, `ram_total_mb`, `ram_avail_mb` |
| `walt` | Tidak dikirim jika tidak didukung; status WALT dari adapter vendor |

Nama field saat ini adalah `low_01pct`. `current`, `min`, `max`, `low_0_1pct`, dan `dropped_frames` bukan field `FpsStats`.

## Menafsirkan FPS

`avg` adalah jumlah frame dibagi total durasi frame. Field low memakai persentil empiris waktu frame; `std_dev_ms` adalah simpangan baku populasi waktu frame. `jank` menghitung frame yang lebih lambat dari 1,5 kali interval target. Respons membatasi angka FPS terkait berdasarkan batas layar yang diketahui.

Jika riwayat frame terukur tidak tersedia, statistik dapat memakai pembacaan sysfs baru atau FPS yang disimpan daemon. Jalur cadangan mengisi rata-rata, puncak, dan kedua low dengan angka yang sama, `frames` menjadi 1, serta jank/simpangan baku menjadi nol. Angka nol itu belum membuktikan render bebas stutter. `fps` bernilai null jika tidak ada sumber yang memberi pembacaan; aplikasi biasa yang dipantau tetap bisa memiliki FPS.

## Sampel dan batas status

Tick daemon memublikasikan CPU/GPU/suhu lewat worker blocking, paling banyak satu worker aktif. `GET_STATS` memakai status tersebut dan membaca data penyusun snapshot lainnya. Setiap stream statistik memiliki kolektor terpisah yang membaca sesuai interval permintaan. Perhitungan beban CPU stream tidak memakai baseline daemon.

`session.active` berarti ada paket yang dipantau. `session.is_game` berarti paket itu adalah sesi game terdaftar. Klien yang khusus memerlukan status game perlu memeriksa flag kedua juga.

`BinderCard` saat ini mengirim nilai tetap `is_floating: false` dan `dnd_mode: 0`. Keduanya tidak melaporkan status jendela/DnD langsung. Wi-Fi, lock status bar, dan refresh rate memakai cache adapter; nilainya bukan pembacaan baru yang membuktikan vendor menerima permintaan. Android arm64 melaporkan `daemon.arch` sebagai `v8a`. Metadata modul menyediakan versi dan commit tampilan jika tersedia, dengan nilai cadangan sesuai kode.

## Auto-record FPS di sisi aplikasi

`BenchmarkRecorder` membaca `StatsParser.streamStats(1000L)` lalu memeriksa paket aktif dan preferensi auto-record. Aplikasi menyimpan ringkasan sampel serta dapat mengekspor CSV ke `Download/auriya/`. Rekaman dimiliki aplikasi dan tidak berisi setiap event frame mentah. Manajer mencoba `LocalSocket` langsung terlebih dahulu, lalu memakai `su` untuk menjalankan `auriyactl stats --stream --json` jika perlu.

Sumber: `src/core/stats/snapshot.rs`, `src/core/stats/fps.rs`, `src/daemon/context/telemetry.rs`, `src/daemon/ipc/handlers.rs`, dan `android/app/src/main/kotlin/dev/auriya/app/data/stats/`.
