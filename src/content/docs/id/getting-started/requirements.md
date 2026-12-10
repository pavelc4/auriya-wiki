---
title: "Persyaratan sistem"
description: "Persyaratan Android, arsitektur, root, dan probe frame opsional."
---

## Persyaratan perangkat

| Kebutuhan | Konfigurasi yang didukung |
| --- | --- |
| Android | Android 13 atau lebih baru, minimal API 33 |
| Arsitektur | `arm64-v8a` / `aarch64` |
| Root manager | Magisk, KernelSU, atau APatch |
| Izin | Root untuk kontrol daemon dan file terbatas; izin overlay untuk HUD opsional |

`module/customize.sh` mewajibkan arm64 dan API 33. `minSdk` aplikasi bernilai 33 di `android/app/build.gradle.kts`, dan `module.yaml` juga menyatakan API 33. Nilai platform NDK yang lebih rendah pada build Rust CI adalah pengaturan kompilasi; nilai tersebut tidak menurunkan persyaratan Android modul terpasang.

## Dukungan probe frame

FAS memerlukan aliran frame eBPF Kala yang berfungsi. Dukungan BPF dan uprobe kernel, izin akses, serta library Android perangkat menentukan keberhasilan pemasangan probe. Gunakan `auriyactl doctor` dan `auriyactl info` untuk memeriksa perangkat, karena versi kernel saja belum cukup.

Jika inisialisasi eBPF gagal, daemon tetap berjalan tanpa controller FAS. Pemantauan FPS dapat memakai listener SurfaceFlinger atau sumber sysfs yang didukung. Tuning khusus perangkat juga bergantung pada node dan layanan Binder yang disediakan ROM.

Lihat [deteksi FPS](/id/internals/fps-detection/), [Kala](/id/internals/kala-research/), dan [instalasi](/id/getting-started/installation/).
