---
title: "Referensi gamelist.toml"
description: "Field per game, nilai bawaan, target FPS, dan mutasi IPC yang didukung."
---

`/data/adb/.config/auriya/gamelist.toml` mencatat paket yang menerima kebijakan sesi game. Template ada di `toml/gamelist.toml`. Setiap tabel `[[game]]` mewakili satu nama paket yang dicocokkan secara persis.

## Field

| Kunci | Tipe | Nilai saat kosong atau kewajiban |
| --- | --- | --- |
| `package` | String | Wajib; nama paket persis |
| `cpu_governor` | String | Wajib; string kosong memakai governor balance global |
| `enable_dnd` | Boolean | Wajib; DnD game juga memerlukan `dnd.default_enable` global |
| `target_fps` | Bilangan atau array bilangan | Opsional; target sesi diambil dari refresh rate layar yang didukung jika kosong |
| `refresh_rate` | Bilangan, Hz | Override layar opsional |
| `mode` | String | Opsional; default Performance, termasuk jika nilainya tidak dikenal |
| `thermal_preset` | String | Preset `sconfig` vendor opsional; memerlukan kontrol termal global dan dukungan perangkat |
| `wifi_lock` | Boolean | `true` |
| `statusbar_lock` | Boolean | `true` |
| `touch_boost` | Boolean | `true` |
| `power_hal` | Boolean | `true` |
| `silence_vibrator` | Boolean | `false` |
| `freeze_rotation` | Boolean | `false` |

Skema tidak memiliki kunci `ceiling` per game. Atur batas frekuensi global di [settings](/id/reference/settings/). Mode game menerima `powersave`, `balance`, `performance`, dan `fast`; jalur penerapan juga menerima alias angka serta `fas` untuk Fast.

Jika `freeze_rotation` bernilai true, Auriya meminta penguncian pada orientasi saat ini. Jika tidak, `window.auto_rotation` global memilih penguncian portrait atau rotasi otomatis. Permintaan dijalankan lewat antrean aktuator dan bergantung pada dukungan ROM.

## Target FPS

Rust menerima `target_fps = 60` maupun `target_fps = [60, 90, 120]`. Keduanya contoh format, bukan daftar game bawaan atau kemampuan perangkat yang sudah diukur. Array menyediakan kandidat target. Jendela mengambang yang terdeteksi daemon mengganti target FAS menjadi 30.

`GameProfile` Kotlin saat ini memakai bilangan nullable untuk `targetFps`. Parser TOML-nya hanya membaca bilangan tunggal. Nilai array FPS dapat hilang jika aplikasi membaca lalu menulis ulang seluruh daftar. Gunakan target tunggal jika file dikelola lewat aplikasi, atau simpan dan periksa kembali konfigurasi berbasis array setelah aplikasi menyimpan perubahan.

## Bagaimana entri ditambahkan dan diubah

`auriyactl add-game <package>` mengirim `ADD_GAME`. Entri baru memakai governor `performance`, mode `performance`, DnD dari default startup, empat sakelar aktif di atas, dan dua sakelar nonaktif. FPS, refresh rate, serta preset termal belum diisi. Paket yang sudah ada menghasilkan error saat ditambahkan lagi.

`auriyactl update-game <package>` mendukung `--mode`, `--fps`, `--fps-array`, `--refresh-rate`, `--governor`, dan `--dnd`. Parser komunikasi menerima token berikut:

| Token | Field |
| --- | --- |
| `gov=<name>` | `cpu_governor` |
| `dnd=<true\|false>` | `enable_dnd` |
| `fps=<number>` | `target_fps` tunggal |
| `fps_array=<nilai-dipisahkan-koma>` | Array `target_fps`, lebih diutamakan daripada `fps` |
| `rate=<Hz>` | `refresh_rate` |
| `mode=<name>` | `mode` |

Token pembaruan yang tidak dikenal dan nilai yang gagal dibaca sebagai nilai opsional akan diabaikan. Tipe pembaruan Rust memiliki lebih banyak field daripada yang dibuka parser komunikasi ini. Untuk field lainnya, edit TOML lewat manajer atau editor root.

## Penyimpanan

`GameList::save` menulis daftar ke `gamelist.toml.tmp`, lalu mengganti nama file tersebut menjadi file tujuan. Penyimpanan mengganti komentar dan field yang tidak dikenal. Kegagalan menyimpan setelah mutasi memori dapat membuat isi memori dan disk berbeda sampai reload atau penyimpanan berikutnya.

Daftar game yang hilang dimuat sebagai daftar kosong. `GameList::load` mengembalikan error untuk file salah format, tetapi pembungkus startup `load_all_from` mencatat error dan memakai daftar kosong. Reload pengawas yang gagal mempertahankan daftar sebelumnya, dengan tiga percobaan dan jeda dua detik. Paket duplikat manual dapat dibaca, profil diambil dari kecocokan pertama, dan penghapusan menghapus semua entri cocok.

Sumber: `src/core/config/gamelist.rs`, `src/daemon/context/gamelist.rs`, `src/daemon/ipc/commands.rs`, `src/daemon/pipeline/apply.rs`, dan `android/app/src/main/kotlin/dev/auriya/shared/config/TomlParser.kt`.

## Contoh lengkap satu game

Contoh ini memakai paket ilustrasi dan hanya field skema. Pilih governor serta refresh rate yang didukung perangkat sebelum menerapkannya:

```toml
[[game]]
package = "com.example.game"
cpu_governor = "schedutil"
enable_dnd = true
target_fps = 60
refresh_rate = 60
mode = "performance"
wifi_lock = true
statusbar_lock = false
touch_boost = true
power_hal = true
silence_vibrator = false
freeze_rotation = false
```

`thermal_preset` sengaja tidak ditulis karena dukungan dan pemetaan nilainya bergantung pada ROM. Tanpa field tersebut, game tidak meminta preset eksplisit. Target FPS memengaruhi perhitungan controller; refresh rate meminta mode layar. Game tetap memerlukan cap/settings render sendiri dan kemampuan hardware yang cukup.

## Mengikuti field sampai diterapkan

| Kelompok field | Konsumen dan efek |
| --- | --- |
| Paket dan mode | Pencarian whitelist, keputusan kebijakan, masuk sesi, profil dasar |
| Governor dan target | Helper profil CPU dan controller FAS |
| Refresh rate | Pemilihan mode didukung, antrean override display, pemulihan saat keluar |
| DnD | Gabungan sakelar global dan per game sebelum permintaan notifikasi |
| Wi-Fi/status bar/touch/power | Perintah actuator sesi jika aktif dan didukung |
| Getaran/rotasi | Permintaan silence serta orientasi opsional |
| Preset termal | Penerapan `sconfig` vendor di bawah kontrol termal global |

Penyimpanan file dan penerapan hardware terpisah. Save dapat berhasil sementara actuator berikutnya gagal. Sebaliknya, save disk gagal setelah mutasi IPC di memori dapat membuat daemon memakai perubahan yang hilang setelah reload. Periksa `list-games`/file serta readback perangkat terkait.

## Batas bilangan dan penulisan ulang

Deserializer FPS skalar Rust meng-cast `i64` atau `u64` menjadi `u32`; tidak setiap skalar di luar rentang ditolak sebelum penyempitan. Array membaca elemen sebagai `u32`. Gunakan target positif dan realistis alih-alih menganggap parsing TOML berhasil sebagai validasi semantik lengkap. Array kosong dan target nol bukan pilihan tuning yang berguna untuk didukung.

Edit aplikasi menulis ulang seluruh daftar model. Field tidak dikenal, komentar, dan array FPS yang tidak didukung dapat hilang walaupun yang diedit game lain. Simpan salinan sebelum mencampur ekstensi manual dengan save manajer. Pengurutan/penghapusan duplikat array target saat runtime tidak otomatis mengubah file tersimpan.
