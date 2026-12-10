---
title: "Panduan kontribusi"
description: "Menyiapkan perubahan terarah dan melaporkan validasi yang benar-benar dijalankan."
---

## Menyiapkan perubahan

Gunakan [repositori Auriya](https://github.com/pavelc4/auriya) untuk perubahan daemon, CLI, dan Android. Simpan perubahan dokumentasi di repositori wiki. Baca jalur kode yang terdampak dan selaraskan halaman Inggris/Indonesia saat perilaku berubah.

Tambahkan tes regresi untuk perubahan perilaku lalu jalankan pemeriksaan komponen terkait. [Panduan build](/id/development/building/) menjelaskan target host dan perangkat, tes Android, benchmark, serta validasi dokumentasi. Tes host belum memverifikasi Binder atau penulisan perangkat pada ponsel.

## Menjelaskan hasil

Jelaskan masalah konkretnya, perilaku setelah perubahan, dan pemeriksaan yang dijalankan. Sertakan pemeriksaan yang gagal atau belum tersedia. Satu commit sebaiknya memuat satu perubahan logis agar bisa dinilai dan dibatalkan secara mandiri.

Untuk perubahan konfigurasi, perbarui tipe dan pemakai Rust, template di `toml/`, serta model/parser Kotlin di `android/app/src/main/kotlin/dev/auriya/shared/`. Periksa pembacaan sekaligus penulisan ulang nilainya.

## Melaporkan masalah

Ikuti [panduan pelaporan masalah](/id/development/debugging/#panduan-pelaporan-masalah-issue-reporting-guide). Sertakan versi terpasang, perangkat/ROM/kernel, root manager, langkah reproduksi, dan diagnostik terkait. Periksa file ekspor sebelum membagikannya.

Jangan masukkan bahan signing, kredensial, atau data pribadi perangkat ke commit. Ikuti format serta penamaan Rust/Kotlin di kode sekitarnya.
