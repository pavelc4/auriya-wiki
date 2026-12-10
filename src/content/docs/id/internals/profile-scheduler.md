---
title: "Penjadwal profil"
description: "Urutan kebijakan, masuk sesi game, aksi FAS, dan pembersihan."
---

`Daemon::decide` menyusun `SystemSnapshot` dan `PolicyContext`, lalu memanggil `PolicyEngine::evaluate` di `src/core/policy/mod.rs`. `Daemon::apply` menjalankan keputusan tersebut di `src/daemon/pipeline/apply.rs`.

## Urutan keputusan

| Kondisi | Keputusan |
| --- | --- |
| Layar mati | `Powersave` |
| Tidak ada paket aktif | `NoForeground` |
| Penghemat baterai aktif dan paket tidak terdaftar | `Powersave` |
| Paket sama, proses valid, terdaftar, FAS aktif dan tersedia | `SameAppFas` |
| Paket sama dan proses valid, tanpa kelayakan FAS | `SameAppMonitor` |
| Paket game baru atau perlu divalidasi ulang dengan PID aktif | `EnterGame` |
| Paket tidak terdaftar, atau game tanpa PID yang bisa dipakai | `NonWhitelisted` |

Layar mati selalu diprioritaskan. Penghemat baterai memiliki pengecualian untuk whitelist. Override aplikasi aktif dipilih pada tahap ingest sebelum kebijakan ini berjalan. Saat layar menyala kembali, paket sebelumnya dianggap kosong agar proses masuk game bisa dijalankan lagi.

## Memasuki game

Mode game default adalah Performance. Jalur apply mengenali powersave, balance, dan fast beserta aliasnya; nilai yang tidak dikenal juga menjadi Performance. Governor game yang kosong memakai governor balance. DnD efektif memerlukan sakelar global dan per game.

Proses masuk membuat status sesi diagnostik, mengunci kontrol vendor yang didukung, menerapkan preset termal, mengatur paket/target FAS, lalu mengantrekan notifikasi game dan mode GameManager. Penerapan profil memakai worker blocking. Perubahan refresh rate, pemasangan eBPF, sakelar Wi-Fi/status bar/touch/daya, getaran, dan rotasi mengikuti konfigurasi serta pemeriksaan dukungannya.

Antrean aktuator memproses perintah Binder yang diterima secara berurutan. Perintah baru bisa dilewati jika antrean penuh. Karena itu, permintaan refresh rate dalam antrean adalah status yang diminta, bukan hasil pembacaan layar yang sudah dikonfirmasi.

## Penyesuaian FAS

Untuk game yang masih aktif dan memenuhi syarat, `run_fas_pipeline` memilih target serta tuning profil saat ini, menyelaraskan probe, lalu menjalankan controller. `BoostGpu`, `BoostCpu`, dan `BoostBalanced` memakai helper profil masing-masing. `Maintain` tidak mengubah penskalaan. `Reduce` mengarah kembali ke profil default runtime.

Controller memakai perhitungan kontrol proporsional di `src/core/fas/compute.rs`; implementasinya belum berupa controller PID lengkap. Helper frekuensi, governor, dan vendor menentukan efek nyata pada perangkat.

## Keluar atau menangguhkan sesi

Pembersihan melepas aksi game, probe, lock vendor, override layar, dan pelacakan proses sesuai keputusan. Saat layar mati, daemon mengirim event keluar game dan mengakhiri sesi diagnostik. Layar yang menyala kembali memicu masuk sesi untuk game aktif. Event loop serta timer dijelaskan di [arsitektur](/id/architecture/overview/).

Pemeriksaan profil mencegah sebagian penulisan berulang, tetapi tick yang stabil tetap bisa membaca file, memublikasikan status, atau menjalankan pekerjaan lain. Profil yang tidak berubah belum berarti I/O atau penggunaan CPU nol.

## Error dan diagnostik

Kegagalan profil dicatat dengan konteks diagnostik. Error tick ditangani tanpa menghentikan event loop, dengan jeda pencatatan 30 detik untuk error identik yang berulang. Lihat [debugging](/id/development/debugging/) untuk diagnostik watchdog, DropBox, dan dukungan perangkat.
