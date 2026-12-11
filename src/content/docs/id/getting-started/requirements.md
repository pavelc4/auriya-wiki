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

FAS membaca stream bersama yang dibuat integrasi Kala. Dukungan BPF dan uprobe kernel, izin akses, serta library Android perangkat menentukan keberhasilan pemasangan sebenarnya. Gunakan `auriyactl doctor` dan `auriyactl info` untuk memeriksa perangkat, karena versi kernel saja belum cukup.

Jika inisialisasi eBPF gagal, daemon tetap berjalan tanpa controller FAS. Pemantauan FPS dapat memakai listener SurfaceFlinger atau sumber sysfs yang didukung. Tuning khusus perangkat juga bergantung pada node dan layanan Binder yang disediakan ROM.

Lihat [deteksi FPS](/id/internals/fps-detection/), [Kala](/id/internals/kala-research/), dan [instalasi](/id/getting-started/installation/).

## Pisahkan dukungan instalasi dan fitur

Pemeriksaan Android/ABI minimum mengizinkan instalasi. Pemeriksaan tidak mensertifikasi susunan transaksi Binder, kontrol sysfs vendor, simbol penyerahan grafis, atau sensor termal perangkat. Dua ponsel dengan versi Android sama dapat memiliki kemampuan berbeda.

| Fitur | Kebutuhan tambahan |
| --- | --- |
| Interval frame Kala | Ring buffer BPF dan uprobe kernel, izin operasi BPF/perf, kandidat `libgui.so` 64-bit yang sesuai, serta target yang memanggilnya |
| Permintaan CPU/GPU dinamis | Node/governor didukung dan penulisan diterima driver |
| Preset termal | Node `sconfig` vendor dan pemetaan bermakna pada ROM |
| FPS SurfaceFlinger | Layanan/transaksi listener tersedia dan callback baru |
| HUD/rekaman | Izin aplikasi serta dukungan siklus service Android |
| Presence Discord | Integrasi terkonfigurasi, keadaan akun, jaringan, serta foreground service diizinkan |

`FrameProbe::new()` hanya membuat poller userspace. Verifikasi/pemasangan BPF terjadi setelahnya, sehingga controller FAS yang sudah dibuat belum membuktikan probe target valid. Controller yang ada juga dapat memakai FPS agregat cadangan. Baca [konstruksi dan pemasangan Kala](/id/internals/kala-research/#konstruksi-pemuatan-dan-pemasangan) saat menafsirkan diagnostik.

Sebelum memilih nilai khusus hardware, ambil `doctor --hw-dump`, refresh rate didukung, serta governor tersedia dari ponsel sebenarnya. Proyek tidak mengklaim setiap SoC, versi kernel, atau konfigurasi root manager mendukung seluruh fitur opsional.
