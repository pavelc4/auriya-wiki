---
title: "Struktur proyek"
description: "Pohon sumber saat ini dan susunan payload modul."
---

## Pohon sumber

```text
auriya/
├── src/
│   ├── main.rs
│   ├── bin/auriyactl.rs
│   ├── cli/
│   ├── common/
│   ├── core/
│   │   ├── config/
│   │   ├── policy/
│   │   ├── fas/
│   │   ├── fps/
│   │   ├── ebpf/
│   │   ├── profile/
│   │   ├── scaling/
│   │   ├── stats/
│   │   ├── status/
│   │   ├── telemetry/
│   │   ├── pid/
│   │   └── logger/
│   ├── daemon/
│   │   ├── engine/
│   │   ├── context/
│   │   ├── model/
│   │   ├── pipeline/
│   │   ├── ipc/
│   │   ├── watcher/
│   │   └── diag/
│   └── platform/
├── android/app/src/main/kotlin/dev/auriya/
│   ├── app/
│   └── shared/
├── toml/
│   ├── settings.toml
│   ├── gamelist.toml
│   └── blacklist.toml
├── module/
├── tests/
│   └── bench/hot_paths.rs
├── .cargo/
├── .github/
├── Cargo.toml
└── module.yaml
```

`android/settings.gradle.kts` hanya menyertakan `:app`. Paket `dev.auriya.shared` berisi model konfigurasi dan parser di dalam modul tersebut. Kode root shell ada di `data/RootShell.kt` milik aplikasi.

Baca [komponen](/id/architecture/components/) untuk pembagian tugas di `src/`, [panduan build](/id/development/building/) untuk perintah, serta [CI/CD](/id/development/ci-cd/) untuk pengemasan.

## Payload modul yang dihasilkan

Aksi pengemasan menyiapkan skrip dan metadata modul beserta `config/*.toml`, `libs/aarch64/auriya`, `libs/aarch64/auriyactl` opsional, checksum biner, dan `libs/app/auriya-app.apk`. Susunan ini dihasilkan di `build/release/module/`; file payload tersebut belum tentu ada pada checkout sumber baru.

Instalasi memindahkan konfigurasi ke `/data/adb/.config/auriya/`, menaruh biner di `system/bin/` modul, mencoba memasang APK, lalu menghapus file sementara. Lihat [siklus hidup modul](/id/architecture/module-lifecycle/).

## Mengikuti perilaku melalui file

| Perilaku | Urutan baca |
| --- | --- |
| Profil otomatis | `engine/loop.rs`, `pipeline/ingest.rs`, `pipeline/decide.rs`, `core/policy/mod.rs`, `pipeline/apply.rs` |
| Aksi berbasis frame | `core/ebpf/stream.rs`, `core/fas/source.rs`, `buffer.rs`, `controller.rs`, `compute.rs`, `pipeline/fas.rs` |
| Perintah socket | `daemon/ipc/commands.rs`, `types.rs`, `handlers.rs`, lalu metode `daemon/context/` terkait |
| Field statistik | `daemon/context/telemetry.rs`, `core/stats/snapshot.rs`, kolektor, lalu `StatsModels.kt` Kotlin |
| Edit konfigurasi | Tipe config Rust, template `toml/`, model Kotlin/`TomlParser.kt`, lalu konsumen daemon |
| Efek Android | `pipeline/actuator.rs`, lalu `platform/binder/actuators/` atau helper platform langsung |

Jalur tabel relatif terhadap `src/` sesuai konteks. File `mod.rs` membuka modul dan tipe bersama, tetapi banyak implementasi dipisah ke subdirektori; rujukan lama ke `daemon/engine.rs` tunggal atau template TOML root mungkin tidak cocok lagi.

## Kepemilikan paket aplikasi

Di bawah `android/app/src/main/kotlin/dev/auriya/app/`, `viewmodel/` mengoordinasikan layar, `data/stats/` memiliki parser stream dan rekaman, `service/` memiliki service overlay/rekaman/tile/Discord, `data/update/` memiliki OTA, `discord/` memiliki integrasi protokol/auth, dan `util/` memuat diagnostik watchdog/exit/versi. Paket shared ada di modul app Gradle yang sama, bukan modul `:shared` mandiri.

Data rekaman privat serta file aplikasi adalah artefak runtime. Staging modul, target Rust, output Gradle, dan `dist/` wiki merupakan output build. Checkout `wiki/` atau `kala/` lokal merupakan repositori/referensi sendiri; keberadaannya tidak otomatis menjadi payload Auriya atau menentukan resolusi dependensi Cargo. `Cargo.lock` menunjukkan revisi Git Kala yang dipakai build Rust.

Lihat [komponen](/id/architecture/components/) untuk masa hidup dan [model data](/id/architecture/data-model/) untuk pemilik state. Direktori bernama `core` saja belum membuktikan seluruh fungsi bebas hardware; periksa import/panggilan ketika memisahkan logika yang dapat diuji host.
