---
title: "Konfigurasi"
description: "Tempat mengubah setelan dan cara perubahan diterapkan ke daemon."
---

## File konfigurasi

Aplikasi manajer menyediakan kontrol untuk setelan global dan profil game. Pengguna root juga dapat mengedit file TOML terpasang secara langsung.

| File di `/data/adb/.config/auriya/` | Kegunaan |
| --- | --- |
| `settings.toml` | Setelan global daemon, penjadwalan frame, WALT, termal, dan rotasi |
| `gamelist.toml` | Nama paket persis dan setelan per game |
| `blacklist.toml` | Pengecualian tambahan dari pemasangan probe frame |

Template ada di `toml/` pada repositori sumber. File terpasang tetap disimpan saat pembaruan modul, jadi pembaruan tidak otomatis mengganti nilai lama dengan default template baru.

## Cara perubahan diterapkan

Pengawas konfigurasi mengamati event Modify/Create pada direktori, termasuk penyimpanan dengan penggantian nama yang didukung. Perubahan settings memicu reload engine dan tick. Perubahan daftar game memublikasikan daftar bersama baru, membangun ulang whitelist, lalu memicu evaluasi. Jika parsing gagal, pembaca daftar game mencoba paling banyak tiga kali dengan jeda dua detik.

Manajer menulis TOML; CLI dapat mengubah field game yang didukung lewat `add-game`, `update-game`, dan `remove-game`. `auriyactl config show`, `config path`, serta `config validate` memeriksa konfigurasi. Belum ada perintah CLI untuk mengubah sembarang kunci global.

`auriyactl reload` memuat ulang daftar game, governor balance, dan status WALT lewat IPC. Perintah ini tidak menjalankan semua pekerjaan pengawas settings engine. Lihat [perilaku reload](/id/reference/settings/#perilaku-reload) untuk pembuatan ulang controller serta status yang dibaca saat startup.

## Nilai salah atau tidak didukung

Kunci konfigurasi yang tidak dikenal Rust diabaikan. Settings salah format mencatat error lalu memakai default Rust. Daftar game salah format menggagalkan startup; reload runtime yang gagal mempertahankan daftar sebelumnya. Lakukan validasi setelah edit manual agar pemulihan tidak menyembunyikan salah ketik.

Parser game Rust mendukung array FPS, sedangkan parser Kotlin saat ini hanya mendukung target tunggal. Penyimpanan aplikasi bisa menghilangkan nilai array. Baca [profil game](/id/reference/gamelist/) sebelum mencampur edit array manual dengan penyimpanan dari aplikasi.

Baca [tuning performa](/id/getting-started/performance-tuning/) untuk memilih nilai, [settings](/id/reference/settings/) untuk kunci global, dan [blacklist](/id/reference/blacklist/) untuk pengecualian probe.
