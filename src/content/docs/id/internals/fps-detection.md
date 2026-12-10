---
title: "Deteksi FPS"
description: "Prioritas sumber FPS, batas usia data, dan perbedaan pemantauan dengan FAS."
---

## Prioritas sumber

`FpsMeter::read` di `src/core/fps/meter.rs` mencoba eBPF, lalu listener FPS SurfaceFlinger, kemudian sysfs. `FpsSource` mencatat `Ebpf`, `SurfaceFlinger`, atau `Sysfs`. `STATUS` menampilkan sumbernya sebagai teks.

| Sumber | Usia data dan penyaringan |
| --- | --- |
| Kala eBPF | Menyimpan 30 durasi frame; menerima durasi mulai 3 ms sampai di bawah 500 ms; kedaluwarsa setelah 750 ms tanpa frame baru |
| SurfaceFlinger | Menerima callback FPS 0,1 sampai 500; cache kedaluwarsa setelah satu detik |
| Sysfs | Pembaca biasa memakai cache 150 ms; `read_fresh` membaca langsung; parser menerima 0 sampai 500 |

Meter menghitung FPS eBPF dari rata-rata durasi frame dan membatasinya pada batas layar yang diketahui. Antrean broadcast dikosongkan tanpa menunggu event baru. Pembacaan sysfs tetap berupa I/O file sinkron, jadi meter tidak bisa disebut selalu bebas blocking.

## Node sysfs

`SysfsFpsReader::detect_sysfs` di `src/core/fps/sysfs.rs` memilih node pertama yang ada, bisa dibaca, dan tidak kosong dengan urutan berikut:

```text
/sys/class/drm/sde-crtc-0/measured_fps
/sys/class/drm/card0/sde-crtc-0/measured_fps
/sys/class/drm/card0/sde_crtc_fps
/sys/class/drm/card0/fbc/fps
/sys/class/graphics/fb0/measured_fps
/sys/class/graphics/fb0/fps
/sys/kernel/debug/mali/fps
/sys/class/misc/mali0/device/fps
```

Parser menerima angka biasa serta format vendor `fps:` / `fps=` yang didukung. Hasil yang gagal dibaca sebagai angka dapat memakai cache sebelumnya. Ketersediaan dan makna node bergantung pada driver layar; angka sysfs belum tentu mewakili distribusi frame per game.

## Sampel tick dan statistik

Daemon menyimpan satu hasil `FpsMeter` per tick. Fallback FAS, diagnostik, dan status yang dipublikasikan memakai sampel tersebut bersama. Stream statistik meminta pembacaan sysfs baru secara terpisah sesuai interval klien. Jalur statistik mengutamakan riwayat FAS terukur jika ada, lalu memakai sumber cadangan.

Pembuatan FAS memerlukan inisialisasi aliran eBPF. FPS SurfaceFlinger atau sysfs tetap bisa muncul tanpa controller FAS. Statistik cadangan dengan `frames = 1` mengulang FPS yang sama pada field rata-rata dan low; nilainya tidak mengukur persentil. Lihat [telemetri](/id/reference/stats-api/).

Gunakan `auriyactl status`, `auriyactl get-fps`, dan `auriyactl doctor` untuk memeriksa ketersediaan. Lihat [Kala](/id/internals/kala-research/) untuk integrasi event frame.
