---
title: "Siklus hidup modul"
description: "Cara modul dikemas, dipasang, dijalankan, diperbarui, dan dihapus."
---

## Pengemasan

`.github/actions/package-module/action.yml` menyalin template modul ke `build/release/module/`. Template konfigurasi dari `toml/*.toml` masuk ke direktori `config/`. Biner Rust disiapkan di `libs/aarch64/`, APK manajer di `libs/app/auriya-app.apk`, dan checksum biner di `checksums.sha256` di samping biner.

Aksi ini mewajibkan biner daemon. CLI atau APK yang tidak ditemukan menghasilkan peringatan. Hasilnya adalah `auriya-<version>-<commit-count>-<short-SHA>-<build_type>.zip` beserta checksum ZIP. Pengemasan rilis juga menyimpan `auriya-app.apk` terpisah. Lihat [CI/CD](/id/development/ci-cd/) untuk perilaku workflow.

## Instalasi

`module/customize.sh` memeriksa arsitektur `arm64` dan Android API 33 atau lebih baru sebelum memasang payload. Installer memeriksa checksum biner yang tersedia jika ada alat checksum, menyalin biner ke `system/bin/` modul, lalu mencoba memasang APK manajer lewat `pm install -r -d -g`.

Installer menyiapkan `settings.toml`, `gamelist.toml`, dan `blacklist.toml` di `/data/adb/.config/auriya/` hanya jika masing-masing file belum ada. Konfigurasi lama tetap tersimpan saat pembaruan. Installer mengatur izin, menerapkan aturan SELinux yang didukung, membuat symlink biner KernelSU/APatch jika direktorinya ada, lalu membersihkan payload sementara.

## Startup saat boot

`module/service.sh` menunggu `sys.boot_completed`. Jika sempat menunggu, skrip menambah jeda tiga detik. Setelah itu skrip memeriksa penanda penghapusan, menerapkan aturan SELinux, mencari biner daemon, memperbarui symlink, menghentikan instans lama, dan menghapus soket lama.

Daemon dijalankan tanpa flag konfigurasi, memakai `setsid` jika tersedia atau `nohup` sebagai cadangan. Output ditambahkan ke `/data/adb/auriya/daemon.log`. Daemon membaca jalur konfigurasi terpasang dari kode internalnya.

Skrip memeriksa keberadaan proses dan soket selama paling lama lima detik. Proses yang sudah berjalan tetapi soketnya belum siap dilaporkan terpisah. Pemeriksaan ini tidak mengirim permintaan IPC; gunakan `auriyactl ping` untuk menguji respons.

## Runtime dan pembaruan

`src/main.rs` memasang diagnostik panic/sinyal, memeriksa root, mengambil lock file, lalu memuat konfigurasi sebelum menyalakan engine. Engine menangani sinyal terminasi dan pembaruan modul yang disiapkan, serta melepas override sesi saat berhenti secara bersih. Aplikasi manajer bisa terhubung setelah startup; daemon dapat menyala tanpa aplikasi tersebut.

## Penghapusan

`module/uninstall.sh` mengirim TERM ke daemon, menunggu hingga lima detik, lalu memakai KILL jika perlu. Skrip menghapus `dev.auriya.app` dan `dev.auriya.app.debug` jika terpasang, soket, konfigurasi, log, symlink biner, serta file sementara yang sesuai. Pengguna diminta menunggu sampai pembersihan selesai sebelum reboot.

Ekspor rekaman atau diagnostik yang ingin disimpan sebelum menghapus modul. Penghapusan aplikasi dan `/data/adb/auriya/` menghilangkan bukti lokal yang dipakai saat mencari masalah.
