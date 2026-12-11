---
title: "Konfigurasi"
description: "Tempat mengubah setelan dan cara perubahan diterapkan ke daemon."
---

## File konfigurasi

Aplikasi manajer menyediakan kontrol untuk setelan global dan profil game. Pengguna root juga dapat mengedit file TOML terpasang secara langsung.

| File di `/data/adb/.config/auriya/` | Kegunaan |
| --- | --- |
| `settings.toml` | Setelan global daemon, penjadwalan frame, WALT, termal, dan rotasi |
| `gamelist.toml` | Nama paket persis dan setelan per game |
| `blacklist.toml` | Pengecualian tambahan dari pemasangan probe frame |

Template ada di `toml/` pada repositori sumber. File terpasang tetap disimpan saat pembaruan modul, jadi pembaruan tidak otomatis mengganti nilai lama dengan default template baru.

## Cara perubahan diterapkan

Pengawas konfigurasi mengamati event Modify/Create pada direktori, termasuk penyimpanan dengan penggantian nama yang didukung. Perubahan settings memicu reload engine dan tick. Perubahan daftar game memublikasikan daftar bersama baru, membangun ulang whitelist, lalu memicu evaluasi. Jika parsing gagal, pembaca daftar game mencoba paling banyak tiga kali dengan jeda dua detik.

Manajer menulis TOML; CLI dapat mengubah field game yang didukung lewat `add-game`, `update-game`, dan `remove-game`. `auriyactl config show`, `config path`, serta `config validate` memeriksa konfigurasi. Belum ada perintah CLI untuk mengubah sembarang kunci global.

`auriyactl reload` memuat ulang daftar game, governor balance, dan status WALT lewat IPC. Perintah ini tidak menjalankan semua pekerjaan pengawas settings engine. Lihat [perilaku reload](/id/reference/settings/#perilaku-reload) untuk pembuatan ulang controller serta status yang dibaca saat startup.

## Urutan save dan reload

<figure class="architecture-diagram sequence-diagram" tabindex="0" role="region" aria-label="Urutan save konfigurasi, geser untuk membaca seluruh peserta">
  <img class="diagram-light" src="/diagrams/config-id-light.svg" width="1043" height="1488" alt="Manajer menulis model TOML melalui root shell lalu meminta reload IPC. Secara terpisah, watcher direktori membaca perubahan file akhir dan memberi tahu engine untuk reload settings atau membangun ulang kelayakan game serta mengevaluasi kebijakan." />
  <img class="diagram-dark" src="/diagrams/config-id-dark.svg" width="1043" height="1488" alt="Manajer menulis model TOML melalui root shell lalu meminta reload IPC. Secara terpisah, watcher direktori membaca perubahan file akhir dan memberi tahu engine untuk reload settings atau membangun ulang kelayakan game serta mengevaluasi kebijakan." />
  <figcaption>Penyimpanan file, reload IPC, dan reload engine memiliki tahap masing-masing. <a href="/diagrams/config-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/config-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

Untuk `UPDATE_GAME` melalui IPC, handler lebih dulu mengubah daftar bersama memakai `Arc::make_mut`, lalu mencoba `GameList::save`. Save gagal membalas `ERR SAVE_GAMELIST` setelah memori berubah; mutasi tersebut tidak dikembalikan. Bandingkan `GET_GAMELIST` dan file terpasang saat memeriksa penyimpanan. Save berhasil dapat memicu notifikasi watcher secara terpisah dan evaluasi kebijakan sesudahnya.

## Nilai salah atau tidak didukung

Kunci konfigurasi yang tidak dikenal Rust diabaikan. Settings salah format mencatat error lalu memakai default Rust. Startup memulihkan daftar game salah format menjadi kosong; reload watcher yang gagal mempertahankan daftar terpublikasi sebelumnya. Lakukan validasi setelah edit manual agar pemulihan tidak menyembunyikan salah ketik.

Parser game Rust mendukung array FPS, sedangkan parser Kotlin saat ini hanya mendukung target tunggal. Penyimpanan aplikasi bisa menghilangkan nilai array. Baca [profil game](/id/reference/gamelist/) sebelum mencampur edit array manual dengan penyimpanan dari aplikasi.

Baca [tuning performa](/id/getting-started/performance-tuning/) untuk memilih nilai, [settings](/id/reference/settings/) untuk kunci global, dan [blacklist](/id/reference/blacklist/) untuk pengecualian probe.

## Memilih jalur edit

Gunakan manajer untuk settings dan profil target tunggal yang dapat dipertahankannya. Gunakan mutasi game CLI untuk scripting field yang dibuka. Gunakan editor root untuk field atau array di luar kemampuan manajer/parser saat ini. Jalur ini mencapai file terpasang yang sama, tetapi validasi serta perilaku penyimpanannya berbeda.

Untuk edit manual, salin file saat ini sebelum perubahan, pertahankan field wajib pada bagian yang ditulis, simpan ke nama final, lalu jalankan `auriyactl config validate`. Periksa isi tersimpan dan log daemon. Restart berhasil belum cukup sebagai validasi karena pemulihan settings/daftar game dapat menyembunyikan input salah format.

Watcher mengamati direktori, tidak hanya inode file lama. Watcher mengabaikan nama sementara daftar game yang memuat `.tmp`, berakhir `~`, atau memuat `.swp`, lalu merespons event file final yang didukung. Penyiapan watcher gagal dicatat dan membuat reload otomatis tidak tersedia. Reload IPC dan restart daemon penuh tetap tindakan berbeda.

## Settings tersimpan dan kontrol sementara

Pemilihan profil aplikasi mengirim permintaan runtime dan menulis mode default model manajer ke settings. Permintaan profil CLI saja hanya mengubah runtime. Level log `set-log`, injeksi, dan perintah WALT juga memiliki masa hidup sendiri; tidak semua kontrol diserialisasi ke TOML.

Setelah perubahan, verifikasi lapisan yang dituju: isi file untuk penyimpanan, keadaan daemon untuk konfigurasi dimuat, serta readback hardware/layanan untuk penerapan nyata. [Referensi settings](/id/reference/settings/) menunjukkan konsumen khusus startup dan [referensi daftar game](/id/reference/gamelist/) menjelaskan kehilangan field saat rewrite serta kegagalan save.
