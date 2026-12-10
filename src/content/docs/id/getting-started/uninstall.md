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
