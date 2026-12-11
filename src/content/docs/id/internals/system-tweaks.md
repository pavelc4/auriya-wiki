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

## Urutan dan penanganan error dalam profil

Performance meminta core online dan governor terpilih, lalu mengaktifkan boost CPU. Helper MediaTek atau Snapdragon dipilih jika vendornya terdeteksi, kemudian kode meminta GPU performance dan mencoba setelan touch, general, scheduler, serta memori. Jika PID diberikan, kode juga meminta affinity game dan prioritas proses. Fast memanggil helper performance ini; margin FAS berbeda berasal dari tuning, bukan algoritme frekuensi umum terpisah.

Kebijakan error berbeda bahkan dalam satu profil. Boost CPU dan mode GPU memakai `?` sehingga dapat kembali lebih awal. Hasil helper vendor diabaikan. `warn_on_err` mencatat kegagalan general/scheduler/memori/touch lalu melanjutkan. Argumen DnD helper profil tidak digunakan; jalur sesi daemon mengelola DnD secara terpisah. Hasil `Ok(())` berarti selesai sesuai kebijakan error ini, bukan sukses transaksional seluruh penulisan.

Helper khusus GPU cukup pendek untuk ditampilkan lengkap:

```rust
pub fn apply_gpu_boost() -> Result<()> {
    debug!(target: "auriya::profile", "Applying GPU BOOST (GPU only, CPU untouched)");
    gpu::set_performance_mode()?;
    Ok(())
}
```

Boost CPU juga meminta GPU balanced. Kode tidak menjamin mode performance GPU sebelumnya dipertahankan. Makna profil mengikuti helper dan [guard penerapan FAS](/id/internals/profile-scheduler/#reduksi-termal-dan-penerapan-aksi).

## Topologi CPU dan perilaku ceiling

`CoreLayout::detect` memeriksa direktori cpufreq core 0 sampai 15, mengelompokkannya menjadi little/big/prime, lalu membaca frekuensi tersedia. Jika tidak ada direktori, kode memakai daftar core cadangan 0 sampai 7; jika klasifikasi tidak berhasil memisahkan kelompok, ada fallback pembagian lain. Ini asumsi pemulihan, bukan spesifikasi hardware terdeteksi.

| Ceiling | Implementasi |
| --- | --- |
| Low | Core tetap online; menulis maksimum little/big dari override kHz atau nilai tengah frekuensi tersedia; prime memakai nilai big |
| Balance | Core tetap online; memulihkan maksimum ke maksimum hardware dan minimum ke minimum hardware |
| High | Core tetap online; menaikkan setiap `scaling_min_freq` ke maksimum hardware core tersebut |

Controller memulihkan node yang dikontrol sebelum berganti level dan melewati level yang sama. Penulisan berhasil dicatat, tetapi pemulihan memakai min/max hardware alih-alih snapshot seluruh cap vendor sebelumnya. Startup juga melepas mount binding ceiling lama dan mereset node frekuensi read-only lama. Jalur ceiling saat ini menulis sysfs langsung tanpa membuat bind mount baru.

Satuan perlu diperhatikan: ceiling dan telemetri frekuensi CPU memakai kHz; telemetri GPU dinormalisasi ke MHz. Periksa adapter sebelum menyalin nilai vendor mentah ke konfigurasi. Batas termal/firmware tetap dapat membatasi clock nyata setelah permintaan berhasil.

## Perilaku adapter GPU

`platform/gpu/mod.rs` menyalurkan operasi ke Adreno, Mali, Xclipse, atau devfreq umum. Pada Adreno, Performance membaca frekuensi tersedia, meminta maksimum tertinggi dan minimum frekuensi tengah, mengatur `max_pwrlevel=0`, serta idle timer 200. Scaling dinamis tetap digunakan. Balance meminta minimum terendah, maksimum tertinggi, governor `msm-adreno-tz`, rentang power level penuh, forcing clock/bus mati, bus splitting aktif, dan idle timer 80.

Powersave Adreno memilih indeks power level maksimum tengah, bukan satu nilai MHz universal, membuka batas bawahnya, serta meminta idle timer 40. Pada KGSL, indeks 0 adalah level daya/frekuensi tertinggi, sehingga urutan angka indeks berbeda dari tabel frekuensi Hz terurut.

Performance Mali meminta indeks OPP 0 pada node gpufreqv2 didukung, policy `always_on` jika ada, serta kontrol devfreq performance. Balance/Powersave melepas fixed OPP dengan -1, meminta `coarse_demand`, dan memakai devfreq balanced. Xclipse serta vendor tidak dikenal memakai jalur devfreq/sysfs sendiri; dispatch Powersave Xclipse saat ini memakai helper balanced. Sebagian besar write opsional best effort, sementara kegagalan tertentu seperti write floor Adreno diteruskan.

Deteksi telemetri GPU dan kontrol yang tersedia terpisah. Node clock terbaca belum berarti minimum/maksimum dapat ditulis, dan label seperti `sgpu` belum berarti seluruh kontrol driver tersedia. Periksa hardware dump sebelum mengartikan boost sebagai permintaan MHz tertentu.

## Operasi general, scheduler, dan memori

`common/init.rs` menerapkan nilai berikut hanya jika node terkait tersedia. Sebagian besar error penulisan individual diabaikan:

| Kelompok | Nilai yang diminta |
| --- | --- |
| Antrean block | `iostats=0`, `add_random=0`, `read_ahead_kb=32`, `nr_requests=32` |
| TCP | Pilihan pertama tersedia dari `bbr3`, `bbr2`, `bbrplus`, `bbr`, `westwood`, `cubic`; flag low-latency/ECN/Fast Open/SACK didukung; timestamps 0 |
| VM | `stat_interval=15`, `page-cluster=0` |
| Sysctl scheduler | Node performance/statistik/autogroup/migrasi/granularity yang tersedia dengan nilai sesuai sumber |
| Sakelar vendor | Opchain, cpufreq bouncing, informasi scheduling task, sched-assist Oplus, dan battery-saver OEM yang tersedia |

Pengaturan itu berlaku global pada subsistem kernelnya. Pengaturan bukan QoS per socket dan belum membuktikan ping game turun. Helper general tidak mengubah kebijakan thermal zone. Kembali ke Balance bukan pemulihan snapshot lengkap setiap pengaturan general.

`common/sched.rs` memakai schedtune top-app dan fitur debug scheduler yang didukung. Performance meminta `prefer_idle=1`, `boost=1`, `NEXT_BUDDY`, dan `NO_TTWU_QUEUE`; Balance meminta `prefer_idle=0`, `boost=1`, `NEXT_BUDDY`, dan `TTWU_QUEUE`. Mask library game serta setelan split-lock tambahan bergantung pada keberadaan node.

Helper memori membaca ukuran RAM dan hanya menerapkan tuning lowmemorykiller lama sampai 8192 MiB. Di atas itu, helper memori gaming/balanced kembali sebelum operasi swappiness/cache-pressure. Jika diterapkan, gaming meminta swappiness 10 dan cache pressure 80; Balance meminta 60 dan 100. Powersave secara terpisah meminta swappiness 60. Perhitungan halaman LMK lama mengasumsikan 4 KiB, sehingga rumus tidak dapat disebut terkalibrasi untuk setiap ukuran halaman atau implementasi LMKD modern.

## Perhitungan dan penerapan WALT

`vendor/walt.rs` menganggap WALT didukung jika `/proc/sys/walt` berupa direktori. Deteksi cluster menggabungkan core dengan `cpu_capacity` sama pada core 0 sampai 31. Jika tidak ada kelompok terbaca, kode memakai tiga cluster tetap sebagai fallback. Nilai WALT stock tersedia disalin sebelum penerapan pertama dan backup memori dapat dipulihkan ketika dinonaktifkan.

`WaltCalculator::calculate_tuning` mengurutkan cluster berdasarkan kapasitas lalu memilih tuning satu, dua, atau banyak cluster. Upmigration Performance dua cluster adalah `clamp(round(capacity_ratio * 50 + 45), 60, 75)`. Untuk tiga atau lebih cluster, kode memakai:

```rust
let up1 = ((r01 * 60.0 + 45.0).round() as u32).clamp(60, 75);
let up2 = ((r12 * 50.0 + 40.0).round() as u32).clamp(75, 85);
```

`r01` dan `r12` adalah rasio kapasitas bertetangga. Downmigration berjarak 15 lebih rendah, saturating pada nol. Mask co-location Performance memuat core di luar cluster kapasitas terkecil dengan ID di bawah 32. Lebih dari tiga kelompok tetap memakai tiga kapasitas pertama untuk dua ambang migrasi ini.

| Mode beberapa cluster | Upmigration | Window policy | Jendela running-average |
| --- | --- | --- | --- |
| Performance | Ambang dari kapasitas | 1 | 10,000,000 ns |
| Balance | 80 untuk dua; 80 dan 90 untuk multi | 2 | 20,000,000 ns |
| Powersave | 90 untuk dua; 90 dan 95 untuk multi | 0 | 20,000,000 ns |

Kasus satu cluster dan cluster hilang memakai konstanta sendiri di `src/core/scaling/walt.rs`. Kode juga menyediakan helper EMA/headroom/load, tetapi keberadaannya tidak berarti ambang migrasi terpasang terus mengikuti utilisasi terukur tiap cluster. `auto_tune=false` memakai tuning yang sudah dihitung jika ada; penerapan pertama tetap memerlukan nilai perhitungan.

Adapter menulis pasangan migrasi dengan urutan yang mencoba menjaga `upmigrate >= downmigrate`, lalu ambang group, window policy, running-average window, dan mask co-location. File hilang menjadi no-op dan sebagian error hanya dicatat. Kartu status menggabungkan flag runtime dan nilai node tersedia; periksa dukungan nyata dengan `auriyactl walt status`.

## Preset termal vendor

`thermal/sconfig.rs` memakai `/sys/class/thermal/thermal_message/sconfig`. Pemetaan preset adalah `class0=11`, `extreme=2`, `dynamic=10`, `incalls=8`, dan `thermal20=20`. Label ini memetakan bilangan vendor, bukan batas suhu Celsius.

Nilai stock diambil sebelum override dan disimpan di `thermal_default` di samping file TOML agar dapat dipulihkan setelah restart daemon. `thermal.default` konfigurasi dapat mengganti nilai pemulihan. Penulisan sementara meminta mode `0666`, lalu drop guard mencoba mode `0444` pada setiap jalur keluar. `sconfig` hilang mencatat peringatan dan mengembalikan sukses tanpa menerapkan nilai.

VendorLock hanya memulihkan nilai yang berhasil disimpan dan menghapus nilai backup ketika mencoba restore. Restore gagal dicatat, tanpa jaminan percobaan berikutnya. Pemulihan ceiling, stock WALT, preferensi display, serta termal mempunyai snapshot dan kebijakan error masing-masing. Reboot menyerahkan kontrol pada kebijakan startup ROM; tindakan itu tidak membuktikan pembersihan sebelumnya berhasil.
