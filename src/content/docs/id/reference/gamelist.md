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

Daftar game yang hilang dimuat sebagai daftar kosong. File salah format menghasilkan error saat startup; reload pengawas yang gagal mempertahankan daftar sebelumnya. Pengawas mencoba membaca paling banyak tiga kali dengan jeda dua detik. Paket duplikat yang ditulis manual tetap dapat dibaca, profil diambil dari kecocokan pertama, dan penghapusan menghapus semua entri yang cocok.

Sumber: `src/core/config/gamelist.rs`, `src/daemon/context/gamelist.rs`, `src/daemon/ipc/commands.rs`, `src/daemon/pipeline/apply.rs`, dan `android/app/src/main/kotlin/dev/auriya/shared/config/TomlParser.kt`.
