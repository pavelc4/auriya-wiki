---
title: "Referensi blacklist.toml"
description: "Mengecualikan awalan paket dari pemasangan eBPF dan memahami reload."
---

## Kegunaan dan pencocokan

`/data/adb/.config/auriya/blacklist.toml` berisi awalan paket yang tidak boleh dipasangi probe eBPF. Template ada di `toml/blacklist.toml`. Pipeline memanggil `is_tamper_sensitive` sebelum pemasangan dan melepas probe yang ada jika cocok.

Pencocokan memakai `starts_with`, bukan persamaan persis. Awalan pendek bisa mengecualikan lebih banyak paket daripada yang dimaksud. Entri kosong atau hanya spasi dibuang saat dimuat; nama paket yang ditanyakan dalam keadaan kosong tidak cocok.

## Format file

Kunci utama adalah `packages`, berupa array string. Pembaca juga menerima alias `package` dan bagian `[blacklist]` opsional dengan array yang sama. Entri tingkat atas serta bagian tersebut digabungkan.

Contoh ringkas ini memakai satu paket yang ada di template:

```toml
packages = ["com.bcadigital.blu"]
```

Pertahankan entri template lain yang dibutuhkan saat mengedit file terpasang. Gunakan nama paket lengkap kecuali memang ingin mencocokkan awalan bersama.

## Perilaku reload

Pembaca konfigurasi memuat file saat startup. Pengawas direktori memuat ulang pada event Modify/Create yang sesuai lalu memberi tahu engine. Kegagalan membaca tidak mengganti daftar saat ini; kesalahan parsing mencatat peringatan dan mempertahankan daftar sebelumnya. Daftar kosong yang berhasil dimuat menghapus pengecualian.

Aplikasi yang dikecualikan masih dapat dipantau lewat sumber cadangan yang tersedia. Ketersediaan SurfaceFlinger/sysfs bergantung pada perangkat, jadi blacklist belum menjamin angka FPS tetap muncul.

## Menyelidiki kompatibilitas

Sebagian aplikasi menolak instrumentasi runtime. Pengecualian probe bisa dipakai untuk menguji interaksi tersebut. Crash saja belum membuktikan vendor RASP, opcode breakpoint, atau mekanisme perlindungan tertentu. Simpan log lalu bandingkan aplikasi dengan dan tanpa probe sebelum menyimpulkan penyebabnya.

Blacklist mengatur pemasangan probe Auriya. Fitur ini tidak menyembunyikan root atau menjamin aplikasi terlindungi akan berjalan. Lihat [Kala](/id/internals/kala-research/) dan [debugging](/id/development/debugging/).

Sumber: `src/core/config/blacklist.rs`, `src/daemon/watcher/config.rs`, serta `src/daemon/pipeline/`.
