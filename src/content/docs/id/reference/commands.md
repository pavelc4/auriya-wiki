---
title: "Referensi perintah"
description: "Kontrol daemon, telemetri, pemeriksaan konfigurasi, dan diagnostik perangkat lewat auriyactl."
---

## Pemanggilan

```text
auriyactl [--socket <path>] <subcommand> [arguments]
```

`--socket` / `-s` memakai default `/dev/socket/auriya.sock`. Jalankan `auriyactl --help` atau `--help` pada subperintah untuk argumen biner terpasang. Perintah yang memeriksa perangkat atau konfigurasi bisa bekerja lokal tanpa memakai soket yang dipilih.

## Daemon dan profil

| Perintah | Kegunaan |
| --- | --- |
| `status` | Status daemon dan telemetri yang tersedia |
| `ping` | Memeriksa respons IPC daemon |
| `get-pid` | Memeriksa PID daemon |
| `enable`, `disable` | Memperbarui flag enabled pada konteks daemon |
| `reload` | Meminta pembaruan daftar game, governor balance, dan WALT lewat IPC |
| `restart` | Menghentikan dan menyalakan ulang secara lokal lewat service modul |
| `set-profile <mode>` | Memilih `fast`, `performance`, `balance`, atau `powersave` saat runtime |
| `set-governor <name>` | Mengubah governor saat ini/default balance |
| `set-fps <fps>`, `get-fps` | Mengatur target controller yang sudah ada atau memeriksa FPS |
| `get-rates` | Membaca refresh rate layar yang didukung |
| `add-game <package>`, `remove-game <package>`, `list-games` | Mengelola daftar game |
| `update-game <package>` | Mengubah `--mode`, `--fps`, `--fps-array`, `--refresh-rate`, `--governor`, atau `--dnd` |
| `walt [status\|on\|off\|auto]` | Memeriksa atau mengatur tuning WALT yang didukung |
| `thermal [status\|preset <name>\|restore]` | Memeriksa Thermal HAL / sconfig vendor, menerapkan preset, atau memulihkan nilai ROM |

Permintaan profil runtime tidak menulis ulang settings global. Lihat [reload settings](/id/reference/settings/#perilaku-reload) dan [field daftar game](/id/reference/gamelist/).

## Diagnostik dan telemetri

| Perintah | Opsi atau kegunaan |
| --- | --- |
| `doctor` | Pemeriksaan daemon, Binder, HAL, eBPF, konfigurasi, dan penanda crash |
| `doctor --hw-dump` | Laporan rinci hardware, sysfs, WALT, dan dukungan kernel |
| `fg` | Task aktif, kelayakan game, mode GameManager, refresh rate, dan memori GPU jika tersedia |
| `config [show\|validate\|path]` | Membaca konfigurasi terpasang, memvalidasi input, atau menampilkan jalur |
| `info` | Hardware/SoC dan kemampuan eBPF |
| `stats` | Satu snapshot; `--json` memberi JSON mentah, `--stream` melanjutkan aliran, `--interval-ms` mengatur interval |
| `monitor` | Tampilan langsung; `--oneline` / `-1` memberi baris, `--interval-ms` / `-i` mengatur interval |
| `log` | Log daemon terbaru; `--follow` / `-f`, `--lines` / `-n`, `--clear`, `--crash`, atau `--dropbox` |
| `list-packages` | Daftar paket terpasang |
| `set-log <level>` | Level tracing langsung: `trace`, `debug`, `info`, `warn`, atau `error` |
| `inject <package>`, `clear-inject` | Mengatur atau menghapus override aplikasi aktif untuk tes |

## Perintah Binder

`auriyactl binder` menyediakan `probe`, `display`, `thermal`, `memtrack [pid]`, `game`, `dnd`, `rate`, `wifi`, `touch`, `statusbar`, `power`, `vibrator`, `window`, `power-save`, `toast`, dan `broadcast`. Ketersediaannya bergantung pada layanan Android serta implementasi vendor. Parser saat ini tidak memiliki subperintah `binder test`.

Baca `--help` setiap perintah sebelum mengubah status. Misalnya, `binder game` menerima aksi, paket, dan nilai opsional; `binder broadcast` menerima aksi serta argumen `--extra key=value` yang dapat diulang.

## Perilaku restart

`auriyactl restart` bekerja lokal. CLI mengirim TERM, menunggu dua detik, mengirim KILL, menghapus file lama `system_status`, mengganti nama `daemon.log` menjadi `daemon.log.old`, lalu menjalankan `service.sh` dengan output ditambahkan ke `restart.log`. Handler IPC `RESTART` memiliki implementasi terpisah. Lihat [siklus hidup IPC](/id/internals/ipc-protocol/#siklus-hidup-konfigurasi).

Sumber: `src/cli/app/commands.rs`, `src/cli/app/mod.rs`, `src/cli/commands/`, dan `src/daemon/ipc/commands.rs`.
