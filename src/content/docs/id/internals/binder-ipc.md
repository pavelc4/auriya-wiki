---
title: "Native Binder IPC"
description: "Adapter layanan Android, callback, aksi berurutan, dan batas kompatibilitas."
---

## Integrasi Binder

Daemon Rust memakai `rsbinder` untuk terhubung ke service manager Android. `src/platform/binder/client.rs` menyediakan status koneksi dan pencarian task aktif. `observer.rs` menerima callback proses. `actuators/` memuat adapter khusus layanan.

Sistem terpasang memakai daemon native dan aplikasi manajer. Dukungan file status lama masih ada di sebagian sumber, tetapi service boot tidak menjalankan companion Java terpisah.

## Adapter layanan

| Adapter | Peran |
| --- | --- |
| `observer.rs` | Callback aktivitas foreground dan siklus hidup proses |
| `actuators/display.rs` dan `surfaceflinger.rs` | Mode layar, permintaan refresh rate, event layar, dan listener FPS |
| `actuators/dnd.rs` | Filter interupsi notifikasi |
| `actuators/power.rs` dan `power_hal.rs` | Penghemat baterai, mode daya, boost, dan hint session |
| `actuators/thermal_hal.rs` | Pembacaan serta callback termal Stable AIDL |
| `actuators/memtrack.rs` | Memori GPU per proses jika tersedia |
| `actuators/game.rs` | Permintaan mode GameManager dan skala resolusi |
| `actuators/wifi.rs` | Lock Wi-Fi latensi rendah |
| `actuators/window.rs` | Operasi rotasi dan skala animasi |
| `actuators/statusbar.rs`, `touch.rs`, `vibrator.rs` | Kontrol status bar, sentuhan, dan getaran yang didukung |
| `actuators/toast.rs` dan `broadcast.rs` | Toast serta notifikasi aplikasi lewat intent |

Jalur tersebut relatif terhadap `src/platform/binder/`. Ketersediaan layanan berbeda antar-ROM. Sebagian adapter memiliki cadangan shell atau sysfs, jadi operasi yang dibuka lewat Binder belum tentu seluruhnya berjalan di Binder.

## Event dan thread worker

Event loop utama membaca callback proses serta notifikasi layar/suhu. Pencarian paket dapat berjalan lewat `spawn_blocking`. Notifikasi kematian layanan activity dan SurfaceFlinger menjadwalkan pendaftaran ulang. Diagnostik descriptor dapat melaporkan ketidakcocokan antarmuka.

`ActuatorWorker` di `src/daemon/pipeline/actuator.rs` menjalankan perintah yang diterima sesuai FIFO pada thread OS khusus. Antrean 64 perintah memakai `try_send`, mencatat peringatan dan melewati perintah baru jika penuh atau tertutup. Pengiriman ke antrean tidak memblokir, tetapi belum menjamin perintah sampai atau berhasil diterapkan.

Pengamatan daya juga memakai probe sysfs DRM/backlight di `client.rs`. Pembacaan yang tidak tersedia dapat memakai cadangan sesuai kode. `BinderCard` statistik memuat field cache dan nilai tetap; lihat [batas telemetri](/id/reference/stats-api/#sampel-dan-batas-status).

## Memeriksa kompatibilitas

Gunakan `auriyactl binder probe`, `binder display`, `binder thermal`, dan `binder memtrack` untuk pembacaan yang tersedia. `auriyactl doctor` memeriksa layanan, sementara `doctor --hw-dump` mengumpulkan laporan perangkat lebih luas. Periksa diagnostik `BINDER_TX_MISMATCH`, `BINDER_SERVER_DIED`, dan `APPLY_ERR` saat permintaan gagal.

Pemakaian Binder saja belum membuktikan perbaikan latensi, memori, baterai, atau jaringan. Uji operasi terkait pada perangkat dan bandingkan hasil pengukuran saat menilai performa.
