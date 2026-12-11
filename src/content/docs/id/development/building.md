---
title: "Membangun proyek"
description: "Pengujian host, kompilasi Android, build aplikasi, dan validasi wiki."
---

## Memilih target Rust

`.cargo/config.toml` menetapkan target default `aarch64-linux-android`. Jalur linker mengarah ke `/opt/android-ndk`, dan runner-nya adalah `bash .cargo/adb-runner.sh`. `cargo test` biasa melakukan kompilasi silang lalu memakai runner tersebut pada perangkat yang terhubung.

Dari root repositori Auriya, pilih target host secara eksplisit untuk build di komputer:

```sh
cargo build --target x86_64-unknown-linux-gnu
cargo test --target x86_64-unknown-linux-gnu
cargo fmt --all -- --check
cargo clippy --target x86_64-unknown-linux-gnu --all-targets --all-features -- -D warnings
```

Tes host mencakup logika portabel. Hasilnya belum membuktikan layanan Binder perangkat, penulisan sysfs, atau pemasangan eBPF berfungsi. Untuk lint target Android pada konfigurasi, gunakan `cargo clippy --all-targets --all-features -- -D warnings` dengan toolchain Android terpasang.

## Biner Rust Android

CI memasang Rust nightly dengan `rust-src`, Android NDK r29, `bpf-linker`, dan `cargo-ndk`. CI menyesuaikan jalur NDK pada konfigurasi lalu membangun kedua biner:

```sh
cargo ndk -t aarch64-linux-android --platform 26 -- build --release --bin auriya --bin auriyactl
```

API 26 di sini adalah platform kompilasi native. Modul terpasang dan manajer memerlukan Android API 33. Profil release memakai `opt-level = "z"`, fat LTO, satu codegen unit, abort saat panic, dan penghapusan simbol.

`kala-ebpf` adalah dependensi Git. Gunakan toolchain di `.github/actions/setup-tools/action.yml` untuk mereproduksi CI, karena dependensi tersebut tidak bisa diasumsikan selalu melewati build objek eBPF-nya.

## Manajer Android

Gradle menyertakan `:app`. Aplikasi memakai `minSdk = 33`, `targetSdk = 37`, dan compile SDK 37 dengan minor API level 1. CI memakai Java 26; kompatibilitas bytecode aplikasi adalah Java 21. Versi aplikasi mengikuti `Cargo.toml` kecuali diubah lewat properti Gradle.

Dari `android/`:

```sh
./gradlew test
./gradlew :app:assembleRelease
```

Konfigurasi penandatanganan dijelaskan di `android/signing.properties.example`. Build release lokal memakai tanda tangan debug jika properti signing asli tidak ada. CI menyediakan bahan signing privat. `DISCORD_CLIENT_ID` dibaca dari properti lokal atau environment untuk build yang mengatur integrasi Discord.

## Benchmark

`Cargo.toml` mendaftarkan benchmark Criterion `hot_paths` di `tests/bench/hot_paths.rs`. Criterion menjadi dependensi pengembangan hanya di luar Android. Jalankan di host:

```sh
cargo bench --target x86_64-unknown-linux-gnu --bench hot_paths
```

Hasil benchmark bergantung pada komputer dan build. Keberadaan suite benchmark tidak menyatakan angka performa perangkat tertentu.

## Situs dokumentasi

Dari checkout wiki ini (`wiki/` jika berada di dalam Auriya, atau repositori wiki mandiri):

```sh
bun install --frozen-lockfile
bun run dev
bun run build
bun run validate
bun run preview
```

Skrip development dan preview memakai port 3000. Hasil produksi masuk ke `dist/`; validasi memeriksa Markdown serta tautan lokal hasil build. `@astrojs/check` saat ini menolak TypeScript 7, jadi `bun run astro check` belum bisa dipakai untuk pemeriksaan tipe dengan lockfile ini. Build dan validasi konten tetap menjadi pemeriksaan terpisah.

## Perilaku build dependensi dan eBPF

`Cargo.lock` yang diperiksa mengunci Kala ke `7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40`. `build.rs` Kala memakai aset BPF paket jika tersedia, tetapi membuat ulang jika aset hilang atau `KALA_REBUILD_BPF` ada di environment. Variabel diperiksa keberadaannya, sehingga nilai `0` tidak mematikan rebuild; hapus variabel dari environment untuk menghindari pemicu eksplisit itu.

Rebuild menjalankan crate `ebpf` mandiri untuk `bpfel-unknown-none`, mencari rustc nightly lewat rustup, dan menyalin objek hasil ke aset library. Jalur ini membutuhkan nightly/rust-src/linker BPF sendiri dan bisa berjalan walaupun build luar menargetkan host. Target Cargo host belum membuktikan build script BPF tidak dijalankan.

Untuk konsumen mandiri pada [Kala](/id/internals/kala-research/#membuat-implementasi-konsumen), kompilasi host memeriksa pemakaian API. Eksekusi membutuhkan library Android, fitur kernel, izin, serta PID target sesuai. `cargo check` tidak menjalankan attach atau memverifikasi akurasi FPS.

## Runner pengujian perangkat

Runner mengirim tiap binary tes ke `/data/local/tmp/auriya-test-<binary-name>`, memberi izin executable, menjalankannya, mengambil marker exit eksplisit, lalu menghapus binary sementara. Runner memakai `ANDROID_SERIAL` jika diisi, atau meminta serial adb. Pilih ponsel yang dimaksud jika beberapa perangkat terhubung.

```sh
ANDROID_SERIAL=YOUR_DEVICE_SERIAL cargo test
AURIYA_TEST_ROOT=1 cargo test
```

`YOUR_DEVICE_SERIAL` adalah placeholder. Bentuk kedua menjalankan binary remote melalui `su` untuk tes berhak istimewa. Default memakai pengguna adb shell. Eksekusi root dan penulisan perangkat memerlukan perangkat tes serta cakupan tes yang diketahui; tes parser/kontrol host tetap terpisah.

## Sesuaikan validasi dengan batas perubahan

| Perubahan | Validasi berguna |
| --- | --- |
| Matematika kebijakan/kontrol | Tes regresi host dengan pengamatan input dan aksi harapan yang pasti |
| Field TOML | Parse/save Rust, round trip parse/serialize Kotlin, serta template default |
| Adapter Binder | Tes helper host dan descriptor/transaksi/readback perangkat |
| Integrasi probe frame | Logika stream/tracker host serta attach, counter, dan perbandingan sumber perangkat |
| Keadaan/rekaman aplikasi | Tes Gradle dan jalur lifecycle/izin Android terkait |
| Wiki | Build produksi, validasi konten/tautan, tema dan layout sempit ter-render |

Simpan perintah, target, dan hasil aktual bersama perubahan. Build release paket saja belum membuktikan tes dijalankan. Workflow build/release ada pada [CI/CD](/id/development/ci-cd/).

## Aset diagram

Sumber Mermaid ada di `public/diagrams/*.mmd`, dengan hasil SVG terang/gelap di sampingnya. Dokumentasi memuat SVG langsung sehingga browser tidak mengunduh atau menjalankan Mermaid untuk membaca halaman. Saat diagram berubah, render kedua tema dari sumber sama dan periksa label, dimensi intrinsik, teks alternatif, serta tautan sumber. Paket Mermaid terpasang tetap tersedia sebagai dependensi penulisan diagram.
