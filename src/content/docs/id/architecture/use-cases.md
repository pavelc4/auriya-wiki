---
title: "Kasus penggunaan"
description: "Tindakan pengguna dan jalur aplikasi, daemon, serta penyimpanan yang menjalankannya."
---

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Tindakan pengguna dan jalur eksekusi">
  <img class="diagram-light" src="/diagrams/usecases-id-light.svg" width="755" height="1067" alt="Instalasi mencapai service.sh dan daemon. Perintah runtime memakai socket, settings tersimpan memakai TOML dan watcher, lalu statistik JSON kembali ke UI, HUD, dan perekam." />
  <img class="diagram-dark" src="/diagrams/usecases-id-dark.svg" width="755" height="1067" alt="Instalasi mencapai service.sh dan daemon. Perintah runtime memakai socket, settings tersimpan memakai TOML dan watcher, lalu statistik JSON kembali ke UI, HUD, dan perekam." />
  <figcaption>Tindakan dan proses yang memilikinya. <a href="/diagrams/usecases-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/usecases-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

## Memasang dan menjalankan

Pasang ZIP modul lewat root manager, lalu reboot. Installer menyiapkan biner dan konfigurasi; `service.sh` menyalakan daemon setelah boot Android selesai. Buka manajer dan berikan akses root. Lihat [instalasi](/id/getting-started/installation/) dan [siklus hidup modul](/id/architecture/module-lifecycle/).

## Mengubah profil

Manajer atau `auriyactl set-profile performance` mengirim perintah profil. Daemon mengambil lock profil dan menerapkannya dengan balasan teks. Manajer juga menyimpan mode default ke settings; permintaan runtime CLI mandiri tidak melakukannya. Kebijakan game dan daya tetap memengaruhi keputusan berikutnya.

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

## Memeriksa perubahan konfigurasi game

Untuk paket ilustrasi, urutan CLI-nya adalah:

```sh
auriyactl add-game com.example.game
auriyactl update-game com.example.game --fps 60 --mode performance
auriyactl list-games
auriyactl config validate
```

Jalankan hanya untuk paket yang hendak diatur; paket yang sudah terdaftar menghasilkan add error. Buka aplikasinya, lalu bandingkan `fg`, `get-pid`, `status`, serta field sesi. Menyimpan entri membuat paket memenuhi whitelist; proses salah atau mode display tidak didukung adalah masalah terpisah. [Deteksi game](/id/internals/game-detection/) mengikuti jalur identitasnya.

## Memakai HUD atau presence Discord opsional

HUD adalah window milik aplikasi yang membutuhkan izin overlay dan siklus service sendiri. HUD dapat menampilkan stream lebih cepat dari tick kebijakan karena stream memiliki kolektor terpisah. Presence Discord juga membutuhkan akun/client terkonfigurasi, preferensi aktif, jaringan, serta izin memulai foreground service. Jeda keluar dua detik menghindari koneksi ulang langsung pada perpindahan game singkat.

Menghentikan fitur tersebut tidak menghentikan daemon. Menutup layar utama aplikasi belum tentu menghentikan foreground service rekaman/presence aktif. Batas baterai Android dapat memengaruhi service aplikasi terpisah dari startup modul native.

## Memperbarui dan memeriksa versi aktif

Manajer memeriksa metadata rilis, mengunduh ZIP modul atau APK terpilih, lalu memakai installer terkait. Update modul menyiapkan file baru dan meminta reboot; update APK saja mengubah manajer. Setelah update, bandingkan versi/protokol aplikasi dan daemon serta uji `ping`. Arsip terunduh atau tampilan installer aplikasi sukses saja belum menunjukkan binary daemon yang sedang berjalan.

Lihat [internal komponen](/id/architecture/components/) untuk updater/service aplikasi, [siklus modul](/id/architecture/module-lifecycle/) untuk pemasangan, serta [debugging](/id/development/debugging/) ketika versi atau perilaku berbeda.
