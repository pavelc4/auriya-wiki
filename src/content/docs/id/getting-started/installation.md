---
title: "Instalasi"
description: "Memasang modul root Auriya dan memeriksa startup setelah boot."
---

## Memasang modul

1. Periksa [persyaratan](/id/getting-started/requirements/): Android 13 atau lebih baru, arm64, dan root manager yang didukung.
2. Unduh ZIP modul dari [rilis GitHub](https://github.com/pavelc4/auriya/releases). Paket rilis memuat daemon, CLI, APK manajer, serta template konfigurasi.
3. Pasang ZIP lewat Magisk, KernelSU, atau APatch. Baca output installer sebelum reboot.
4. Reboot, buka Auriya, lalu berikan akses root saat diminta.

Installer menolak arsitektur atau API Android yang tidak didukung. Checksum yang tidak cocok membatalkan instalasi ketika verifikasi checksum dijalankan. Pemasangan APK manajer dicoba lewat `pm install -r -d -g`; kegagalannya dilaporkan sebagai pemasangan manajer yang dilewati, sementara pemasangan daemon dapat berlanjut.

## Konfigurasi dan pembaruan

Installer menyiapkan file settings, daftar game, dan blacklist di `/data/adb/.config/auriya/` hanya jika belum ada. Pembaruan modul mempertahankan file tersebut. Baca [konfigurasi](/id/getting-started/configuration/) saat ingin memakai kunci atau default baru.

## Setelah reboot

`module/service.sh` menyalakan daemon setelah boot Android dengan jalur konfigurasi internal. Skrip memeriksa keberadaan proses dan soket. Untuk menguji respons IPC, jalankan dari terminal root:

```sh
auriyactl ping
auriyactl doctor
```

Jika startup gagal, periksa `/data/adb/auriya/daemon.log` dan `boot_error.log` jika ada. Lihat [debugging](/id/development/debugging/), [penggunaan pertama](/id/getting-started/first-run/), serta [siklus hidup modul](/id/architecture/module-lifecycle/).
