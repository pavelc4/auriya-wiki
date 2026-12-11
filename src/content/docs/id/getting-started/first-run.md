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

## Ambil baseline sebelum sesi game

Baca versi/protokol daemon, profil, paket foreground, dan sumber tersedia. Memori GPU hilang atau suhu null berbeda dari nol terukur. Manajer mencoba telemetri lokal langsung, lalu CLI root jika gagal terhubung; statistik lokal biasa tidak membutuhkan internet.

Tambahkan satu paket game yang diketahui, pilih target FPS tunggal didukung, dan pertahankan sakelar perangkat opsional pada nilai yang dipahami. Buka game lalu bandingkan `auriyactl fg` dengan `get-pid`, kemudian periksa `session.is_game` serta sumber FPS. Entri game dapat ada tanpa proses hidup yang cocok, dan pemantauan dapat berjalan di luar sesi game.

## Memahami perubahan tiap kontrol

| Kontrol | Pemilik |
| --- | --- |
| Pemilihan profil | Manajer mengirim runtime request dan menyimpan mode default model |
| Editor game | Manajer menulis ulang TOML game; watcher daemon memuatnya |
| Metrik/layout HUD | Preferensi aplikasi dan service overlay |
| Auto-record per paket | Preferensi dan recorder aplikasi, bukan flag TOML daemon |
| Statistik langsung | Sumber/kolektor daemon serta pemformatan aplikasi |
| Update/Discord | Fitur jaringan opsional aplikasi dengan siklus sendiri |

Matikan dan nyalakan layar setelah tes awal untuk memeriksa pemulihan sesi: layar mati memilih Powersave, lalu bangun memaksa masuk game lagi. Berpindah ke aplikasi lain seharusnya melepas aksi game sesuai kebijakan. Ambil log jika lock/refresh masih tertahan; status UI cache saja belum membuktikan keadaan perangkat.

Untuk rekaman, simpan tes singkat dan periksa CSV sebelum mengandalkan capture panjang. Ringkasan sesi memakai FPS sampel dengan filter/snapping pada [telemetri](/id/reference/stats-api/). Aktifkan HUD, rekaman, dan Discord satu per satu saat menyelidiki perilaku service aplikasi masing-masing.
