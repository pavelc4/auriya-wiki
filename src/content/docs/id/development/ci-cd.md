---
title: "Workflow CI/CD"
description: "Job build, artefak modul, publikasi rilis, dan efek workflow."
---

## Workflow dan job

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Job workflow build dan perpindahan artefak">
  <img class="diagram-light" src="/diagrams/ci-build-id-light.svg" width="452" height="1047" alt="Setup manual mendahului job Rust dan Android paralel. Artefaknya masuk pengemasan, lalu ZIP modul dan checksum dipakai notifikasi selesai atau gagal yang opsional." />
  <img class="diagram-dark" src="/diagrams/ci-build-id-dark.svg" width="452" height="1047" alt="Setup manual mendahului job Rust dan Android paralel. Artefaknya masuk pengemasan, lalu ZIP modul dan checksum dipakai notifikasi selesai atau gagal yang opsional." />
  <figcaption>Dependensi build dan file yang dipindahkan antarjob. <a href="/diagrams/ci-build-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/ci-build-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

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

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Persiapan dan publikasi rilis">
  <img class="diagram-light" src="/diagrams/ci-release-id-light.svg" width="424" height="1850" alt="Rilis manual memublikasikan commit versi dan tag sebelum build dari tag. Pengemasan berhasil mengizinkan unggah rilis, lalu update.json di-commit dan dipush. Paket gagal melewati publikasi rilis." />
  <img class="diagram-dark" src="/diagrams/ci-release-id-dark.svg" width="424" height="1850" alt="Rilis manual memublikasikan commit versi dan tag sebelum build dari tag. Pengemasan berhasil mengizinkan unggah rilis, lalu update.json di-commit dan dipush. Paket gagal melewati publikasi rilis." />
  <figcaption>Perubahan repositori dan publikasi artefak memiliki tahap terpisah. <a href="/diagrams/ci-release-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/ci-release-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

Setup rilis manual menghapus awalan `v` opsional, menambahkan `.0` pada versi dua komponen, memperbarui `Cargo.toml` dan `Cargo.lock`, lalu membuat commit, tag, serta push. Setup yang dipicu tag memakai tag tersebut. Job release berikutnya mengambil tag yang sudah ditentukan.

Job release akhir memakai `softprops/action-gh-release@v3` dengan catatan rilis otomatis dan meminta unggahan ZIP, checksum arsip, serta APK terpisah. Job kemudian mengambil `main`, menulis ulang `update.json`, membuat commit jika berubah, dan melakukan push. URL changelog mengarah ke rilis GitHub terbaru. Workflow tidak mengekstrak catatan dari `CHANGELOG.md` lokal.

Tindakan publikasi tersebut dijalankan oleh workflow. Build dokumentasi lokal tidak memicunya.

## Notifikasi dan kegagalan

`telegram-notify` dapat mengirim pesan awal, mengunggah ZIP yang selesai, mengirim pesan kegagalan, dan menghapus pesan awal. Notifikasi selesai/gagal bergantung pada ID pesan awal. Kegagalan build/paket menghentikan pekerjaan yang bergantung padanya; job release juga mewajibkan pengemasan berhasil. Permintaan Telegram memakai curl dan perlu dinilai dari hasil API, bukan hanya exit status aksi.

`module.yaml` menetapkan minimal API 33, `arm64-v8a`, tag `system`, `daemon`, dan `utility`, serta pola aset `auriya-*-release.zip`. Flag kompilasi native API 26 tidak mengubah persyaratan instalasi tersebut.

Sumber: kedua file workflow, `.github/actions/setup-tools/action.yml`, `.github/actions/package-module/action.yml`, `.github/actions/telegram-notify/action.yml`, `Cargo.toml`, `android/app/build.gradle.kts`, dan `module.yaml`.

## Dependensi job dan perpindahan artefak

```text
Build:   setup -> {rust-binary, android-apk} -> package -> notify
Release: setup -> {rust-binary, android-apk} -> package -> release
```

Setiap job memiliki checkout dan filesystem sendiri. Setup selesai lebih dulu tidak memindahkan instalasi alat atau Git credential helper ke job lain; job tersebut mengulang aksi setup. Dependensi meneruskan status dan output yang dideklarasikan, sementara `upload-artifact`/`download-artifact` memindahkan file.

Artefak Rust memuat file release `auriya*`, termasuk CLI dan checksum individual. Job package mengunduhnya ke direktori target. Artefak APK diunduh ke working directory, sehingga aksi package mencari `app-arm64-v8a-release.apk`, lalu wildcard APK arm64, kemudian APK pada jalur `app`. Kecocokan pertama disalin ke staging ZIP dan salinan mandiri dibuat dalam job tersebut.

Artefak `auriya-module` yang diunggah saat ini hanya memuat `build/release/*.zip` dan `*.sha256`. Job release berikutnya mengunduh artefak itu tetapi juga meminta `build/release/auriya-app.apk`. APK mandiri tidak dibawa glob artefak tersebut. Keberadaannya di job package tidak menjamin ada di job release; periksa output unggahan ketika mengharapkan aset APK terpisah. ZIP modul masih dapat berisi APK yang disiapkan di dalamnya.

## Urutan pembuatan paket

1. Salin `module/*` ke staging, isi `config/` dari `toml/*.toml`, lalu coba lokasi template cadangan jika penyalinan gagal.
2. Cari/salin APK manajer dan wajibkan daemon native. CLI atau APK hilang mencetak peringatan.
3. Buat checksum dari binary native staging.
4. Baca versi, SHA pendek, serta jumlah commit; perbarui metadata `module.prop` staging.
5. Hapus placeholder staging, kompres Deflate melalui 7-Zip, dan tulis checksum arsip.
6. Terbitkan output nama/versi/ukuran dan ringkasan Actions, lalu unggah artefak terpilih.

Sebagian besar perintah shell package memakai `set -e`, tetapi penyalinan tertentu mengabaikan error secara eksplisit. Job package hijau masih perlu diperiksa peringatan serta isinya saat mendiagnosis file opsional hilang. Checksum arsip memverifikasi arsip tersebut; checksum binary dipakai installer.

## Batas validasi dan publikasi

Workflow yang diperiksa tidak menjalankan `cargo test`, Clippy, format, atau tes Gradle sebagai gate terpisah. Workflow mengompilasi/mengemas dan memublikasikan sesuai job di atas. Laporkan pemeriksaan sumber/tes secara terpisah dari run workflow hijau.

Persiapan release manual mengubah file versi, membuat commit/tag, dan memublikasikannya sebelum kompilasi berikutnya. Build gagal setelahnya tidak membatalkan efek repositori itu. Release dari tag mengikuti tag tersebut. Commit `update.json` akhir merupakan publikasi lain, terpisah dari unggahan rilis GitHub.

Notifikasi Telegram juga aksi eksternal. Keberhasilannya mengikuti kredensial terkonfigurasi dan hasil API; ID pesan awal tidak ada menonaktifkan jalur notifikasi selesai/gagal. Operasi publikasi/notifikasi ini tidak termasuk build wiki lokal.
