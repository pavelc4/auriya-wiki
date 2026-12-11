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

## Ubah jalur yang lengkap

Ikuti perilaku dari pemanggil sampai konsumen sebelum mengedit. Perintah IPC baru mencapai parser, tipe command, handler, metode context, pemanggil CLI/aplikasi, penanganan balasan, serta dokumentasi protokol. Field telemetri baru mencapai kolektor, snapshot/serialisasi Rust, parser/model Kotlin, serta UI/ekspor pemakai. Bedakan pembacaan hilang dari nol terukur ketika skema mendukungnya.

Untuk key konfigurasi, uji default ketika hilang dan nilai eksplisit. Parse/serialize lewat manajer serta Rust; jika tidak, save aplikasi yang tidak terkait dapat membuang nilainya. Bedakan pemulihan startup dari reload runtime dan jelaskan kebutuhan restart.

## Tes yang menjawab perilaku

Gunakan pengamatan pasti untuk tes kebijakan/controller murni: paket/whitelist/daya/PID untuk keputusan, atau interval/target/margin/kelas untuk aksi. Uji jalur error/restore adapter dan penutupan/lag stream konsumen. Hindari tes yang hanya mengulang konstanta tanpa memeriksa perilaku hasilnya.

Tes host tidak mengesahkan transaksi Android hardcoded. Untuk perubahan Binder, catat SDK/descriptor target, susunan permintaan, balasan/readback, fallback, dan pembersihan. Untuk eBPF, selaraskan layout record kernel dengan decoder userspace dan uji pemasangan nyata pada perangkat didukung.

[Panduan build](/id/development/building/) memuat perintah. Laporkan exit/hasil aktual serta pemeriksaan perangkat yang tidak tersedia. Job pengemasan sukses bukan pengganti tes; benchmark ignored atau tes bergantung fixture perlu disebutkan.

## Dokumentasi yang bisa dipakai mengimplementasikan

Jelaskan input, urutan eksekusi, pemilik data, rumus/satuan, tautan sumber, kegagalan, serta pemulihan subsistem yang diubah. Sertakan potongan asli atau contoh lengkap berlabel jika membantu membuat konsumen. Pisahkan contoh dari pengukuran perangkat dan kaitkan penjelasan khusus dependensi dengan revisinya.

Perbarui kedua bahasa dan validasi anchor setelah heading berubah. Untuk visual, periksa tema terang/gelap, layout sempit, keyboard, scroll tabel/kode, serta sumber diagram. Pisahkan commit sumber/konten dan style situs sebagai perubahan logis ketika dapat diperiksa mandiri.
