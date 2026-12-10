---
title: "Workflow CI/CD"
description: "Job build, artefak modul, publikasi rilis, dan efek workflow."
---

## Workflow dan job

| File | Pemicu | Izin |
| --- | --- | --- |
| `.github/workflows/build.yml` | `workflow_dispatch` manual | `contents: read` |
| `.github/workflows/release.yml` | Push tag `v*` atau dispatch manual dengan input `version` wajib | `contents: write` |

Job build memakai `ubuntu-24.04`. Setup mendahului job `rust-binary` dan `android-apk` yang berjalan paralel, lalu pengemasan. Workflow build berakhir dengan notifikasi; workflow release memublikasikan hasil hanya jika pengemasan berhasil dan proses tidak dibatalkan.

## Setup bersama

`.github/actions/setup-tools/action.yml` memasang Temurin Java 26, Android NDK r29, Rust nightly dengan `aarch64-linux-android` serta `rust-src`, biner `bpf-linker` 0.11.0, `cargo-ndk`, dan alat kompresi `p7zip-full` serta `zstd`.

Setup juga mengatur credential helper Git untuk dependensi privat. CI membuat `android/signing.properties` dan mengambil bahan signing privat untuk APK. Simpan nilainya di secrets repositori; dokumentasi hanya menjelaskan fungsi konfigurasinya.

## Build biner dan aplikasi

Job Rust menyesuaikan jalur NDK pada konfigurasi, lalu menjalankan:

```sh
cargo ndk -t aarch64-linux-android --platform 26 -- build --release --bin auriya --bin auriyactl
```

Job menghapus simbol biner, menulis checksum masing-masing, dan mengunggah `rust-binary` dari `target/aarch64-linux-android/release/auriya*`. Cache Cargo memakai hash lockfile serta cache registry/Git.

Job Android menjalankan `./gradlew :app:assembleRelease` dari `android/`, dengan `DISCORD_CLIENT_ID` dari variable atau secret Actions. Hasil diunggah sebagai `android-apk` dari `android/app/build/outputs/apk/release/*.apk`.

## Pengemasan dan artefak

`package-module` menyalin template modul dan `toml/*.toml` ke staging, mencari APK yang diunduh, lalu menambahkan biner Rust serta checksum. Biner daemon wajib ada; CLI/APK yang hilang menghasilkan peringatan. Penyalinan konfigurasi juga memiliki jalur cadangan.

| Output | Arti |
| --- | --- |
| `auriya-<version>-<count>-<SHA>-<type>.zip` | Modul siap pasang, dengan label pengemasan `debug` atau `release` |
| Nama ZIP ditambah `.sha256` | Checksum arsip |
| `auriya-app.apk` | Salinan manajer terpisah yang disiapkan untuk publikasi rilis |
| `auriya-module` | Artefak Actions berisi ZIP dan checksum arsip |

Kedua workflow memakai perintah kompilasi release; label paket `debug` tidak memilih APK debug Gradle. Aksi pengemasan menuliskan ukuran artefak ke ringkasan Actions.

Versi diambil dari `Cargo.toml`, SHA pendek dari Git, dan `versionCode` modul dari `git rev-list --count HEAD`. Pengemasan release mengambil riwayat penuh. Pengemasan build memakai checkout default, sehingga hitungannya dapat mengikuti riwayat dangkal. VersionCode Android default dihitung dari versi semantik kecuali diubah lewat properti Gradle; nilainya terpisah dari jumlah commit modul.

## Publikasi rilis

Setup rilis manual menghapus awalan `v` opsional, menambahkan `.0` pada versi dua komponen, memperbarui `Cargo.toml` dan `Cargo.lock`, lalu membuat commit, tag, serta push. Setup yang dipicu tag memakai tag tersebut. Job release berikutnya mengambil tag yang sudah ditentukan.

Job release akhir memakai `softprops/action-gh-release@v3` dengan catatan rilis otomatis dan mengunggah ZIP, checksum arsip, serta APK terpisah. Job kemudian mengambil `main`, menulis ulang `update.json`, membuat commit jika berubah, dan melakukan push. URL changelog mengarah ke rilis GitHub terbaru. Workflow tidak mengekstrak catatan dari `CHANGELOG.md` lokal.

Tindakan publikasi tersebut dijalankan oleh workflow. Build dokumentasi lokal tidak memicunya.

## Notifikasi dan kegagalan

`telegram-notify` dapat mengirim pesan awal, mengunggah ZIP yang selesai, mengirim pesan kegagalan, dan menghapus pesan awal. Notifikasi selesai/gagal bergantung pada ID pesan awal. Kegagalan build/paket menghentikan pekerjaan yang bergantung padanya; job release juga mewajibkan pengemasan berhasil. Permintaan Telegram memakai curl dan perlu dinilai dari hasil API, bukan hanya exit status aksi.

`module.yaml` menetapkan minimal API 33, `arm64-v8a`, tag `system`, `daemon`, dan `utility`, serta pola aset `auriya-*-release.zip`. Flag kompilasi native API 26 tidak mengubah persyaratan instalasi tersebut.

Sumber: kedua file workflow, `.github/actions/setup-tools/action.yml`, `.github/actions/package-module/action.yml`, `.github/actions/telegram-notify/action.yml`, `Cargo.toml`, `android/app/build.gradle.kts`, dan `module.yaml`.
