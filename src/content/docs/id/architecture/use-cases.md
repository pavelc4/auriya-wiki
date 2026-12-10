---
title: "Kasus penggunaan"
description: "Tindakan pengguna dan jalur aplikasi, daemon, serta penyimpanan yang menjalankannya."
---

## Memasang dan menjalankan

Pasang ZIP modul lewat root manager, lalu reboot. Installer menyiapkan biner dan konfigurasi; `service.sh` menyalakan daemon setelah boot Android selesai. Buka manajer dan berikan akses root. Lihat [instalasi](/id/getting-started/installation/) dan [siklus hidup modul](/id/architecture/module-lifecycle/).

## Mengubah profil

Manajer atau `auriyactl set-profile performance` mengirim `SET_PROFILE PERFORMANCE`. Daemon mengambil lock profil dan menerapkan profil yang diminta. Konfirmasinya berupa teks biasa. Kebijakan game dan kondisi daya tetap memengaruhi keputusan berikutnya; permintaan runtime tidak menulis ulang konfigurasi global.

## Menambah atau mengedit game

Manajer menulis konfigurasi game, sementara perintah CLI dapat mengubah field yang didukung lewat IPC. `ADD_GAME`, `REMOVE_GAME`, dan `UPDATE_GAME` memperbarui daftar bersama lalu menyimpan `gamelist.toml` dengan penggantian nama file sementara. Pengawas direktori kemudian memperbarui kelayakan game. Lihat [profil game](/id/reference/gamelist/) untuk daftar field serta sebagian field yang diterima oleh pembaruan IPC.

## Mengatur setelan global

Ubah setelan di manajer atau edit `settings.toml` dengan akses root. Pengawas memicu `Daemon::reload_settings` dan tick. Controller FAS yang sudah ada dapat menerima tuning baru; perubahan interval polling eBPF memerlukan restart untuk membuat ulang alirannya. Lihat [perilaku reload](/id/reference/settings/#perilaku-reload).

## Memainkan game terdaftar

Event Binder menandai perpindahan aplikasi aktif. Daemon memvalidasi informasi proses dan mengevaluasi kebijakan. Game terdaftar dengan PID dapat memulai sesi, menerapkan profilnya, memasang probe frame yang didukung, dan mengantrekan aksi game yang diaktifkan. Keluar dari game atau mematikan layar melepas status game. Saat layar menyala lagi, game di latar depan melewati proses masuk sesi kembali.

## Membaca telemetri langsung

`StatsParser.streamStats` pada manajer mencoba `LocalSocket` Android terlebih dahulu. Jika gagal, aplikasi menjalankan `auriyactl stats --stream --json` lewat `su`. Aplikasi membaca baris JSON dan mengirim `STOP` saat menutup aliran langsung. [Referensi telemetri](/id/reference/stats-api/) menjelaskan nilai null dan keterbatasan sumber data.

## Merekam sesi

`BenchmarkRecorder` berjalan di aplikasi. Statistik dialirkan ketika dibutuhkan oleh UI, rekaman, atau preferensi auto-record. Auto-record memeriksa `session.active`, nama paket, dan preferensi paket tersebut. Rekaman otomatis diselesaikan saat sesi yang dipantau menjadi tidak aktif atau paket berganti, dan layanan rekaman foreground dijaga selama perekaman. Data sesi disimpan oleh aplikasi; ekspor CSV memakai `Download/auriya/`.

Rekaman ini berisi sampel statistik, bukan seluruh event frame daemon. Flag `session.is_game` pada daemon membedakan sesi game dari `session.active`.
