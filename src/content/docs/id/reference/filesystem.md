---
title: "Referensi sistem berkas"
description: "Jalur konfigurasi terpasang, IPC, payload modul, dan diagnostik."
---

## Konfigurasi dan status runtime

| Jalur | Kegunaan |
| --- | --- |
| `/data/adb/.config/auriya/settings.toml` | Setelan global |
| `/data/adb/.config/auriya/gamelist.toml` | Profil game |
| `/data/adb/.config/auriya/blacklist.toml` | Pengecualian probe tambahan |
| `/dev/socket/auriya.sock` | Soket IPC daemon; dibuat dengan upaya pemberian mode `0666` |

Template konfigurasi berasal dari `toml/` dan disiapkan di `config/` dalam ZIP modul. Instalasi mempertahankan file yang sudah ada. Soket membawa perintah teks, termasuk `INJECT`, `GET_STATS`, dan `SET_PROFILE`.

## Log dan diagnostik

Semua jalur berikut berada di `/data/adb/auriya/`:

| Nama | Kegunaan |
| --- | --- |
| `daemon.log` | Log utama daemon |
| `daemon.log.old` | Log yang diganti namanya oleh jalur restart CLI |
| `restart.log` | Output peluncuran service dari restart CLI |
| `crash.log` | Laporan crash panic |
| `boot_error.log` | Laporan kegagalan startup |
| `auriya.lock` | Lock satu instans |
| `alive.marker` | Penanda runtime/keluarnya proses sebelumnya |
| `signal.marker` | Bukti sinyal native |
| `dropbox/` | Laporan forensik lokal |

Baca [debugging](/id/development/debugging/) sebelum restart, mengosongkan log, atau menghapus modul ketika bukti kegagalan masih diperlukan.

## Modul terpasang

`/data/adb/modules/auriya/` memuat metadata, skrip service/action/uninstall, kebijakan SELinux, serta `system/bin/auriya` dan CLI jika dikemas. Installer mengatur izin direktori/file serta menandai skrip/biner yang dijalankan dengan `0755`.

Jika direktori biner KernelSU/APatch tersedia, instalasi dan startup membuat symlink Auriya di `/data/adb/ksu/bin/` serta `/data/adb/ap/bin/`. Payload sementara di `libs/` dihapus setelah pemasangan; folder tersebut tidak menyimpan salinan biner atau APK kedua secara permanen.

Sumber: `src/common/constants.rs`, `src/core/config/path.rs`, `src/cli/commands/restart.rs`, serta skrip `module/`.
