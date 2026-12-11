---
title: "Referensi settings.toml"
description: "Setelan global bawaan, pemakainya, dan batas pemuatan ulang."
---

Daemon membaca `/data/adb/.config/auriya/settings.toml`. Template repositori ada di `toml/settings.toml`; `module/customize.sh` memasangnya hanya jika file tujuan belum ada. Daemon memakai jalur internal ini tanpa flag `--settings`.

## Nilai bawaan

```toml
[daemon]
log_level = "info"
check_interval_ms = 2000
default_mode = "balance"

[cpu]
default_governor = "schedutil"

[dnd]
default_enable = true

[window]
auto_rotation = false

[fas]
enabled = true
default_mode = "balance"
thermal_threshold = 90.0
poll_interval_ms = 100
target_fps = 60

[dynamic_governor]
enabled = true
cv_threshold = 0.22
debounce_frames = 3

[walt]
enabled = true
auto_tune = true

[ceiling]
default = "balance"

[thermal]
enabled = true

[modes.powersave]
margin = 5.0
thermal_threshold = 80.0

[modes.balance]
margin = 2.0
thermal_threshold = 90.0

[modes.performance]
margin = 1.0
thermal_threshold = 95.0

[modes.fast]
margin = 0.0
thermal_threshold = 95.0
```

## Kontrol global

Nilai berikut berasal dari template bawaan. Field yang hilang atau salah format belum tentu memakai nilai cadangan yang sama.

| Kunci | Nilai bawaan | Pemakaian runtime |
| --- | --- | --- |
| `daemon.log_level` | `"info"` | Filter tracing saat startup; gunakan `auriyactl set-log debug` untuk perubahan langsung |
| `daemon.check_interval_ms` | `2000` | Jeda timer normal, minimal 100 ms; tick game memakai 500 ms dan tick saat suspensi 2000 ms |
| `daemon.default_mode` | `"balance"` | Mode cadangan konfigurasi; pemilihan profil runtime juga memakai `active_mode` bersama |
| `cpu.default_governor` | `"schedutil"` | Governor untuk balance; gunakan governor yang tersedia pada perangkat |
| `dnd.default_enable` | `true` | Mengizinkan DnD bersama `enable_dnd` per game; nilainya juga disalin sebagai default IPC tambah game saat startup |
| `window.auto_rotation` | `false` | Mengunci portrait jika false; melepas rotasi jika true, kecuali game meminta `freeze_rotation` |
| `walt.enabled` | `true` | Mengaktifkan tuning WALT yang didukung |
| `walt.auto_tune` | `true` | Mengaktifkan tuning WALT otomatis |
| `ceiling.default` | `"balance"` | Tingkat batas frekuensi CPU default |
| `ceiling.low_freq_little_khz` | Tidak ditulis | Batas Low opsional untuk klaster little, dalam kHz |
| `ceiling.low_freq_big_khz` | Tidak ditulis | Batas Low opsional untuk klaster big, dalam kHz |
| `thermal.enabled` | `true` | Mengizinkan preset `sconfig` per game pada perangkat yang mendukung |
| `thermal.default` | Tidak ditulis | Nilai mentah pemulihan `sconfig` opsional; jika kosong memakai nilai ROM yang direkam |

## Kontrol penjadwalan frame

| Kunci | Nilai bawaan | Pemakaian runtime |
| --- | --- | --- |
| `fas.enabled` | `true` | Mengizinkan FAS jika controller tersedia |
| `fas.default_mode` | `"balance"` | Pilihan awal `FasTuning::from_settings`; tuning dalam sesi memakai `FasTuning::for_mode` sesuai profil aktif |
| `fas.thermal_threshold` | `90.0` | Ambang suhu cadangan jika mode tuning tidak memiliki tabel yang cocok |
| `fas.poll_interval_ms` | `100` | Parameter polling aliran Kala; dibatasi 1 sampai 500 ms |
| `fas.target_fps` | `60` | Nilai konfigurasi yang dibaca; daemon saat ini menginisialisasi target dari mode layar dan memilih target sesi di `pipeline/fas.rs` |
| `dynamic_governor.enabled` | `true` | Mengaktifkan klasifikasi bottleneck; saat dimatikan boost memakai klasifikasi seimbang |
| `dynamic_governor.cv_threshold` | `0.22` | Ambang koefisien variasi untuk klasifikasi |
| `dynamic_governor.debounce_frames` | `3` | Lama bertahan sebelum kelas bottleneck baru diterima |
| `modes.<name>.margin` | Lihat template | Margin FPS yang dikurangi dari target terpilih |
| `modes.<name>.thermal_threshold` | Lihat template | Ambang suhu FAS per mode |

Jika game tidak memiliki `target_fps`, pipeline FAS saat ini mengambil kandidat dari refresh rate layar yang didukung, menyaringnya berdasarkan batas refresh rate terpasang, lalu memakai 60 jika daftar kosong. Jendela mengambang yang terdeteksi memakai target FAS 30 FPS. Angka ini mengatur penjadwal; game belum tentu merender pada kecepatan tersebut.

## Perilaku reload

Pengawas direktori memanggil `Daemon::reload_settings` di `src/daemon/engine/mod.rs` lalu memicu tick. Proses ini memperbarui governor balance, mode konfigurasi, interval normal, setelan WALT, konfigurasi batas frekuensi, dan settings bersama. Controller FAS yang sudah ada menerima tuning lewat `set_tuning` jika lock tersedia; pemrosesan sesi juga menyegarkan tuning setelah reload.

Mengubah `fas.enabled` tidak membuat controller yang belum ada. Lakukan restart setelah mengaktifkan FAS jika saat startup FAS mati, atau setelah mengubah `fas.poll_interval_ms`, karena nilai tersebut dipakai oleh aliran eBPF yang sudah dibuat. Reload file tidak memuat ulang filter tracing. Default DnD untuk IPC tambah game tetap memakai nilai yang disalin saat startup. Rotasi dan termal membaca settings bersama ketika jalur penerapannya berjalan; reload tidak membuat ulang seluruh daemon.

`auriyactl reload` mengirim IPC `RELOAD`. Handler-nya memuat ulang daftar game serta menyegarkan governor balance dan status WALT. Cakupannya lebih sempit daripada reload engine dari pengawas settings.

## Parser dan keselarasan Android

`Settings::load` membuat file yang hilang dari default Rust jika memungkinkan. Semua bagian teratas memiliki default serde. Field di dalam bagian yang ditulis tetap bisa wajib. Kesalahan parsing dicatat lalu fungsi mengembalikan `Settings::default()`, jadi daemon yang berhasil menyala bisa memakai setelan hasil pemulihan. Gunakan `auriyactl config validate` untuk mendeteksi input yang salah.

Kunci yang tidak dikenal diabaikan. Model Kotlin dan parser ada di `android/app/src/main/kotlin/dev/auriya/shared/`. Konstruktor `FasConfig` Kotlin saat ini masih memakai default polling 300 ms, sedangkan nilai awal parser, default Rust, dan template memakai 100 ms. Nilai cadangan saat polling dan CV salah format juga berbeda. Pertahankan nilai valid yang ditulis secara eksplisit dan jangan menganggap semua konstruktor atau jalur pemulihan sama dengan template.

Sumber: `src/core/config/settings.rs`, `src/core/fas/tuning.rs`, `src/daemon/pipeline/fas.rs`, `src/daemon/context/gamelist.rs`, dan `android/app/src/main/kotlin/dev/auriya/shared/config/TomlParser.kt`.

## Perubahan settings menjadi keputusan

`daemon.default_mode` dan mode aktif runtime bersama menyediakan keadaan profil default. Masuk game dapat memilih mode per game, lalu FAS lanjutan mengambil margin/ambang suhu dari profil aktif tersebut. `fas.default_mode` karena itu tidak terus menimpa tuning semua game. `fas.target_fps` dibaca tetapi tidak mengganti pemilihan target per game/display pada pipeline saat ini.

Margin dikurangi: `adjusted_target = max(target + offset - margin, 1)`. Menaikkannya melonggarkan target proporsional untuk interval tetap. `cv_threshold` mengelompokkan interval lambat bervariasi rendah ke heuristik GPU dan variasi lebih tinggi ke CPU. `debounce_frames` bertambah per panggilan klasifikasi, bukan setiap event mentah diterima. Baca [perhitungan controller lengkap](/id/internals/profile-scheduler/) sebelum mengubahnya.

Ambang suhu mengikuti sumber termal yang dipilih controller. Nilainya bukan target suhu baterai, bukti semua sensor mengukur tempat sama, atau izin melewati proteksi ROM. `thermal.enabled` mengatur penerapan preset vendor; kontrol ini terpisah dari perbandingan suhu FAS.

## Pemeriksaan reload menurut konsumen

| Perubahan | Verifikasi |
| --- | --- |
| Governor/mode default/timer | Periksa state/log setelah tick watcher; keadaan game bisa memilih profil lain |
| Margin/CV/tuning termal | Periksa evaluasi FAS setelah reload live dan pemilihan mode aktif |
| Interval polling | Restart agar stream dibuat ulang, lalu periksa interval pada log |
| FAS diaktifkan setelah mati saat startup | Restart untuk membuat controller yang belum ada |
| Filter log | Pakai `set-log` atau restart; reload file tidak memuat ulang tracing |
| DnD default game baru dari IPC | Restart untuk memperbarui default tambah-game yang disalin saat startup |

Skema tidak menolak semua mode tidak dikenal, nilai semantik di luar rentang, atau key salah ketik. `config validate` memeriksa parser yang diimplementasikan, dan log runtime menunjukkan fallback. Pertahankan bagian lengkap ketika edit manual karena default serde untuk bagian hilang berbeda dari field wajib di bagian yang sudah ditulis.
