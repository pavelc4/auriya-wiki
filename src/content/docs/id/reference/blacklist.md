---
title: "Referensi blacklist.toml"
description: "Mengecualikan awalan paket dari pemasangan eBPF dan memahami reload."
---

## Kegunaan dan pencocokan

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Pengecualian probe dan reload">
  <img class="diagram-light" src="/diagrams/blacklist-id-light.svg" width="536" height="1490" alt="Muat prefix blacklist saat startup atau file berubah. Parse berhasil mengganti daftar, kegagalan mempertahankannya. Prefix cocok melewati atau melepas probe, sementara pemantauan serta kebijakan profil tetap memiliki aturan terpisah." />
  <img class="diagram-dark" src="/diagrams/blacklist-id-dark.svg" width="536" height="1490" alt="Muat prefix blacklist saat startup atau file berubah. Parse berhasil mengganti daftar, kegagalan mempertahankannya. Prefix cocok melewati atau melepas probe, sementara pemantauan serta kebijakan profil tetap memiliki aturan terpisah." />
  <figcaption>Pengecualian berlaku untuk pemasangan probe. <a href="/diagrams/blacklist-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/blacklist-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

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

## Implementasi dan cakupan

Predikat saat ini adalah:

```rust
pub fn is_tamper_sensitive(pkg: &str) -> bool {
    let trimmed = pkg.trim();
    match trimmed.is_empty() {
        true => false,
        false => match BLACKLIST.read() {
            Ok(guard) => guard.iter().any(|p| trimmed.starts_with(p)),
            Err(_) => false,
        },
    }
}
```

Tidak ada wildcard, regex, pengecualian negatif, atau penanda exact match. Awalan ilustrasi `com.example.bank` juga cocok dengan `com.example.bank.beta` dan `com.example.bankother`. `*` literal hanya karakter pada awalan. Jalur lock error menghasilkan false, sehingga read lock gagal tidak menjadi mode kecualikan-semua.

Loader memangkas entri dan menggabungkan array, lalu mengganti daftar global dengan write lock. File tidak ada tidak memulihkan daftar bank hardcoded bawaan: proses dimulai dengan daftar kosong dan template terpasang menyediakan pengecualian. Menghapus file saat runtime juga berbeda dari berhasil memuat `packages = []`, karena pembacaan gagal mempertahankan memori lama.

Pencocokan blacklist mengatur sinkronisasi probe, bukan keanggotaan whitelist, seluruh efek profil, semua telemetri, atau visibilitas root. Paket bisa terdaftar sebagai game sekaligus dikecualikan dari probe. Untuk tes kompatibilitas, simpan daftar lama, tambahkan awalan penuh yang dimaksud, periksa reload pada log, buka ulang aplikasi, lalu bandingkan log pemasangan. Aplikasi berhasil terbuka saja belum membuktikan penyebabnya mekanisme proteksi tertentu.
