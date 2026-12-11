---
title: "Menghapus Auriya"
description: "Menghapus modul dan menyimpan konfigurasi atau diagnostik yang masih dibutuhkan."
---

## Sebelum menghapus

Ekspor rekaman yang ingin disimpan dan cadangkan konfigurasi jika perlu. Penghapusan menghapus `/data/adb/.config/auriya/`, `/data/adb/auriya/`, serta aplikasi manajer. Periksa file ekspor di luar lokasi tersebut secara terpisah.

## Hapus lewat root manager

Tandai Auriya untuk dihapus di Magisk, KernelSU, atau APatch lalu ikuti petunjuk reboot dari manajer tersebut. `service.sh` memeriksa penanda penghapusan setelah boot Android dan dapat menjalankan `uninstall.sh`.

Skrip penghapusan menghentikan daemon dengan TERM, menunggu hingga lima detik, lalu memakai KILL jika perlu. Skrip menghentikan paksa dan mencoba menghapus paket manajer release/debug, menghapus soket serta direktori konfigurasi/log, menghapus symlink biner Auriya pada KernelSU/APatch, dan membersihkan file sementara yang sesuai.

Skrip mencoba beberapa format penghapusan PackageManager secara berurutan. Skrip tidak memiliki loop tiga percobaan dengan batas waktu. Jika output pembersihan terlihat, tunggu `Auriya uninstall complete. Safe to reboot.` sebelum reboot lagi.

Lihat `module/uninstall.sh` serta [siklus hidup modul](/id/architecture/module-lifecycle/) untuk perilaku sumbernya.

## Data terhapus dan pemeriksaan setelahnya

Konfigurasi daemon serta default termal tersimpan ikut terhapus bersama `/data/adb/.config/auriya/`. Log native, laporan forensik, serta lock/marker dihapus bersama `/data/adb/auriya/`. Penghapusan PackageManager menargetkan paket release dan debug manajer, termasuk preferensi/rekaman privat sesuai perilaku uninstall Android.

CSV ekspor `Download/auriya/` dan `AuriyaLogs.tar.gz` berada di luar direktori tersebut. Periksa terpisah saat menentukan data yang dipertahankan. Pembersihan sementara juga cocok dengan `/data/local/tmp/auriya*`, termasuk bukti staging OTA.

Setelah root manager selesai menghapus dan reboot, periksa modul sudah tidak ada dan daemon `auriya` tidak lagi merespons. Menghapus APK manajer saja meninggalkan modul native yang dipasang terpisah. Menonaktifkan modul juga berbeda dari uninstall: konfigurasi dan diagnostik dapat tetap ada untuk diaktifkan kembali.

Pemulihan sebelum proses keluar bersifat best effort dan dapat terputus saat terminasi paksa. Uninstall tidak mengulang semua nilai sysfs sebelumnya. Jika penghapusan dipakai untuk diagnosis keadaan perangkat, simpan bukti sebelum/sesudah dan bandingkan lagi setelah inisialisasi reboot ROM.
