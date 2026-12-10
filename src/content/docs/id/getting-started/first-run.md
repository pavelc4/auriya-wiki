---
title: "Penggunaan pertama"
description: "Menghubungkan manajer, memeriksa daemon, dan mengaktifkan fitur opsional."
---

## Menghubungkan manajer

Setelah instalasi dan reboot, buka Auriya lalu berikan akses root. Service boot menyalakan daemon secara mandiri dari aplikasi. Akses root diperlukan untuk mengelola konfigurasi terbatas dan operasi daemon; aplikasi dapat mencoba soket langsung untuk telemetri.

Pastikan aplikasi menampilkan informasi daemon saat ini sebelum mengubah profil. Terminal root dapat memeriksa koneksi:

```sh
auriyactl ping
auriyactl status
auriyactl config validate
```

`ping` seharusnya melaporkan `PONG` lewat pesan status CLI. Jika daemon tidak terhubung, ikuti [debugging](/id/development/debugging/) sebelum mengubah tuning.

## Mengaktifkan fitur opsional

Tambahkan paket game di manajer lalu pilih profilnya. Perhatikan permintaan izin notifikasi dan pengecualian optimasi baterai saat memakai layanan latar belakang. HUD mengambang memerlukan izin overlay. Preferensi rekaman adalah setelan aplikasi yang terpisah dari TOML profil game daemon.

Buka game terdaftar, lalu periksa telemetri. FPS, suhu, atau field GPU yang kosong bisa menunjukkan sumber data tidak didukung. Bandingkan dengan `auriyactl doctor` dan [batas telemetri](/id/reference/stats-api/).

Lanjutkan ke [konfigurasi](/id/getting-started/configuration/) dan [tuning performa](/id/getting-started/performance-tuning/).
