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
