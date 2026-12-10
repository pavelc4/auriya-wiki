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
