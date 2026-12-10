---
title: "Tweak sistem"
description: "Helper profil, kontrol vendor, dukungan perangkat, dan pemulihan status."
---

## Jalur perangkat dan profil

`src/core/profile/apply.rs` memanggil adapter di `src/platform/`. Kontrol CPU ada di `cpu/`, GPU di `gpu/mod.rs`, sensor termal serta `sconfig` di `thermal/`, tuning vendor di `vendor/`, dan operasi memori/scheduler/storage/sentuhan bersama di `common/`.

| Profil/helper | Perilaku yang diminta |
| --- | --- |
| Performance | Menyalakan core tersimpan, mengatur governor terpilih, mengaktifkan boost, meminta performa vendor/GPU, menerapkan perubahan touch/scheduler/memori yang didukung, dan opsional mengatur proses game |
| Fast | Memakai helper performance; tuning FAS menyediakan preset margin nol |
| Balance | Mengatur governor yang diberikan, mematikan boost, meminta status vendor/GPU normal, dan memulihkan setelan touch/scheduler/memori seimbang |
| Powersave | Memilih governor tersedia dengan prioritas schedutil atau walt, mematikan boost, meminta GPU powersave serta scheduler/memori seimbang, dan mengatur swappiness ke 60 |
| GPU boost | Meminta mode performa GPU |
| CPU boost | Mengatur governor/boost/scheduler dan proses secara opsional, sambil meminta mode GPU seimbang |

Ini adalah permintaan implementasi. Sebagian kegagalan penulisan dicatat atau diabaikan, sementara sebagian diteruskan sebagai error. Node yang tidak tersedia dan hasil tingkat atas yang sukses belum membuktikan semua perubahan berhasil.

## Deteksi dan cache

Adapter mendeteksi lalu menyimpan jalur CPU, governor yang tersedia, topologi, identitas vendor, dan jalur perangkat terpilih. Susunan setiap perangkat berbeda. Gunakan `auriyactl doctor --hw-dump` untuk memeriksa perangkat saat ini, karena jalur atau governor tertentu belum tentu ada.

Setelan WALT diselaraskan dari konfigurasi global. Sakelar Power HAL, touch, Wi-Fi, DnD, status bar, getaran, dan rotasi per game ditangani oleh jalur sesi game daemon. Lihat [profil game](/id/reference/gamelist/) dan [adapter Binder](/id/internals/binder-ipc/).

## Lock vendor

`VendorLock` di `src/platform/vendor/lock.rs` membaca sakelar vendor tetap yang tersedia, menyimpan nilai ketika penulisan berhasil, lalu menulis nilai konfigurasi. `unlock_all` mencoba memulihkan nilai tersimpan tersebut. Implementasi saat ini tidak membuat bind mount atau mengubah izin node itu.

| Node | Nilai yang diminta saat game |
| --- | --- |
| `/sys/module/mtk_fpsgo/parameters/perfmgr_enable` | `0` |
| `/sys/module/perfmgr/parameters/perfmgr_enable` | `0` |
| `/sys/module/perfmgr_policy/parameters/perfmgr_enable` | `0` |
| `/sys/module/perfmgr_mtk/parameters/perfmgr_enable` | `0` |
| `/sys/module/migt/parameters/glk_fbreak_enable` | `0` |
| `/sys/module/migt/parameters/glk_disable` | `1` |
| `/proc/game_opt/disable_cpufreq_limit` | `1` |

Layanan vendor masih bisa menimpa setelan. Daemon memiliki pemeriksaan governor berkala terbatas yang dapat mengirim `VENDOR_CLOBBER` beserta daemon vendor yang terdeteksi. Diagnostik ini melaporkan ketidakcocokan yang diamati; hasilnya tidak membuktikan lock permanen terhadap semua penulis vendor.

## Pemulihan

Keluar sesi dan shutdown bersih melepas kontrol game yang didukung, memulihkan batas frekuensi serta termal yang dilacak, lalu mengembalikan setelan sesuai profil. Penghentian paksa bisa memotong urutan tersebut. Simpan diagnostik sebelum restart ketika menyelidiki pemulihan yang tidak selesai.
