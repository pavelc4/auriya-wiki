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

## Kenali artefak yang dipasang

ZIP siap pasang menyediakan skrip siklus modul dan binary native. APK mandiri menyediakan manajer. Memasang APK tanpa modul tidak menghasilkan daemon root, dan pemasangan modul dapat berhasil walaupun pemasangan APK opsional dilewati.

Nama rilis memuat versi, jumlah commit, hash pendek, serta tipe pengemasan. `.sha256` arsip memeriksa ZIP unduhan; installer juga mempunyai checksum binary jika disertakan. Keduanya pemeriksaan berbeda. Jika installer melaporkan alat checksum tidak ada, proses berlanjut tanpa perbandingan binary. Unduh dari rilis yang dimaksud dan baca output sebenarnya, tanpa menganggap setiap instalasi sukses menjalankan verifikasi.

## Memeriksa tiap tahap

| Tahap | Bukti |
| --- | --- |
| Pemasangan root manager | Modul terlihat aktif dan output installer menunjukkan file terpasang |
| Peluncuran boot | Proses `auriya` dan log daemon tersedia |
| Startup IPC | `auriyactl ping` menerima respons protokol |
| Konfigurasi | `config validate` dan entri game sesuai |
| Fitur opsional | Pemeriksaan khusus seperti `binder probe`, `get-rates`, dan log attach eBPF |

Jika CLI tidak ada di PATH, gunakan `/data/adb/modules/auriya/system/bin/auriyactl` dari terminal root. Aplikasi yang tidak terpasang karena tahap dilewati dapat dipasang dari APK rilis sesuai; ini terpisah dari perubahan file modul native. Jika startup native gagal, ambil buktinya sebelum memasang ulang atau menghapus data.

Saat update, simpan konfigurasi dan ekspor aplikasi yang dibutuhkan. TOML lama dipertahankan, sehingga default baru tidak otomatis mengganti pilihan lama. Setelah reboot, bandingkan versi aplikasi/daemon dan ulangi [pemeriksaan pertama](/id/getting-started/first-run/).
