---
title: "Kala"
description: "Integrasi Auriya dengan probe frame Kala dan batas diagnostiknya."
---

[Kala](https://github.com/pavelc4/kala) menyediakan waktu frame lewat dependensi Git `kala-ebpf`. Auriya membungkus `FrameProbe` di `src/core/ebpf/stream.rs` dan meneruskan durasi yang diterima ke pemantauan FPS serta FAS.

## Integrasi dengan Auriya

`EbpfFrameStream::new` membuat probe, membatasi batas waktu polling konfigurasi menjadi 1 sampai 500 ms, lalu menyalakan thread `auriya-ebpf`. Integrasi memakai channel perintah untuk attach/detach serta channel broadcast Tokio berkapasitas 4096 untuk durasi frame.

Ketika belum ada PID terpasang, worker menunggu perintah. Jika sudah ada, worker membaca antrean perintah lalu memanggil `recv_with_deadline`. Setiap pelanggan menerima event durasi secara mandiri. Permintaan attach/detach menunggu balasan worker dengan batas satu detik.

Pipeline daemon memilih PID target dan menyelaraskan pemasangan. Frame pertama yang berhasil serta simbol yang dipasang dicatat. Sebelum melepas probe, worker dapat membaca penghitung kernel untuk event terkirim, ring drop, dan kegagalan pembacaan argumen.

## Makna pengukuran

Kala memasang probe pada jalur penyerahan grafis Android. Durasi frame yang diterima menjadi input perhitungan Auriya. Setiap event belum tentu mewakili frame berbeda yang benar-benar ditampilkan panel. Penyaringan, buffering, pembatasan refresh rate, dan sumber cadangan memengaruhi FPS yang dilaporkan.

Pencarian simbol, susunan record kernel, dan ukuran buffer internal dependensi mengikuti revisi Kala yang dikunci. Periksa revisinya di `Cargo.lock` saat menyelidiki rincian tersebut. Wrapper Auriya tidak membuktikan latensi probe universal atau aliran tanpa kehilangan data.

## Kegagalan dan pengecualian

Kegagalan inisialisasi membuat daemon tetap berjalan tanpa FAS. Pemantauan FPS masih dapat memakai SurfaceFlinger atau sysfs. Probe yang berhasil dibuat juga bisa gagal dipasang pada PID tertentu atau tidak menerima frame. Gunakan `auriyactl doctor`, `auriyactl info`, dan log daemon untuk membedakan kasusnya.

Paket yang cocok dengan [konfigurasi blacklist](/id/reference/blacklist/) dikecualikan dari pemasangan. Melepas instrumentasi dapat membantu menyelidiki aplikasi yang menolak probe, tetapi belum menjamin kompatibilitas dengan pemeriksaan integritasnya.
