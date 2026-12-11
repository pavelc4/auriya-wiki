---
title: "Tuning performa"
description: "Memilih target game dan membandingkan perubahan lewat telemetri yang tersedia."
---

## Mulai dari target yang didukung

Pilih batas FPS game yang bisa dipertahankan perangkat, lalu pilih refresh rate layar yang sesuai. Permintaan refresh rate tidak membuka batas FPS game. Periksa `auriyactl get-rates`, setelan game, dan telemetri nyata sebelum menaikkan target.

`mode` game memilih profil dasar. Governor dan sakelar game menentukan perilaku sistem yang diminta. FAS menambahkan keputusan berbasis frame jika Kala tersedia; angka FPS dari sumber lain belum membuktikan FAS aktif.

## Nilai tuning FAS

| Mode | Margin bawaan, FPS | Ambang bawaan, °C |
| --- | --- | --- |
| `powersave` | 5.0 | 80.0 |
| `balance` | 2.0 | 90.0 |
| `performance` | 1.0 | 95.0 |
| `fast` | 0.0 | 95.0 |

Controller mengurangi target dengan margin. Pemrosesan sesi saat ini memilih tuning sesuai profil aktif lewat `FasTuning::for_mode`; `fas.default_mode` menyediakan tuning awal. Ambang ini adalah input controller, bukan rekomendasi suhu baterai atau permukaan yang aman. Pilihan sensor, batas ROM, dan pendinginan fisik tetap berpengaruh.

Nilai dynamic governor bawaan adalah `cv_threshold = 0.22` dan `debounce_frames = 3`. Ubah saat menyelidiki perilaku klasifikasi, lalu bandingkan beban kerja yang sama. Nilai ini tidak menjanjikan FPS atau penghematan daya tertentu.

## Pilihan per game

Gunakan `target_fps`, `refresh_rate`, `mode`, dan `cpu_governor` sebagai dasar. Aktifkan DnD, lock Wi-Fi, lock status bar, touch boost, Power HAL, penguncian rotasi, dan penonaktifan getaran sesuai kebutuhan. `thermal_preset` adalah override `sconfig` vendor yang didukung. Batas frekuensi diatur global; tidak ada kunci `ceiling` per game.

Target FPS yang tidak diisi memakai kandidat refresh rate layar pada pipeline FAS. Rust juga mendukung array, tetapi parser TOML manajer saat ini hanya mempertahankan bilangan tunggal. Lihat [profil game](/id/reference/gamelist/) sebelum memakai array.

## Terapkan dan bandingkan

Pengawas settings dapat memperbarui tuning controller FAS yang sudah ada. Lakukan restart untuk membuat ulang aliran eBPF setelah mengubah interval polling, atau membuat controller yang mati saat startup. Lihat [batas reload](/id/reference/settings/#perilaku-reload).

Ubah satu setelan setiap kali dan ulangi adegan game yang sama. Catat FPS low, simpangan waktu frame, suhu, dan data baterai jika sumbernya tersedia. Snapshot cadangan dengan satu sampel FPS tidak bisa membuktikan persentil waktu frame, dan rekaman singkat belum mewakili kondisi termal sesi panjang.

## Tafsirkan feedback sebelum memilih perubahan

Margin FAS lebih besar menurunkan target yang disesuaikan. Perhitungan proporsional menjadi lebih longgar untuk interval sama; margin bukan tambahan boost frekuensi. Margin lebih kecil mendekatkan perhitungan ke target nominal. Kelas `Gpu`/`Cpu` berasal dari variasi interval, bukan bukti langsung saturasi GPU/CPU. Lihat [rumus serta contoh](/id/internals/profile-scheduler/#perhitungan-proporsional-dan-satuannya).

`poll_interval_ms` membatasi waktu tunggu receive worker eBPF. Nilai ini tidak menentukan FPS game atau menunda setiap frame tersedia selama interval tersebut. `daemon.check_interval_ms` mengatur timing kebijakan biasa, sementara game memakai timer 500 ms sendiri. Interval HUD/stream mengatur sampling klien. Mengubah satu nilai tidak berarti mengubah ketiga cadence sekaligus.

Jika FPS kira-kira terbagi dua atau empat saat sumber berubah, periksa perulangan buffer Kala dan simbol terpilih terlebih dahulu. Jika FPS melebihi rate game, bandingkan cakupan compositor/sysfs dan pembatasan display. Tuning frekuensi tidak memperbaiki makna sumber pengukuran yang salah.

## Membuat perbandingan yang dapat diulang

Catat adegan/settings game, target dan permintaan refresh, sumber, versi aplikasi/daemon, suhu awal, keadaan charger, serta modul lain. Ambil baseline, ubah satu parameter, lalu ulangi dengan keadaan termal awal yang sebanding. Lanjutkan cukup lama untuk mengamati masalah yang dinilai, seperti reduksi akibat panas atau perpindahan adegan.

Simpan CSV sampel asli bersama ringkasan manajer. Ringkasan dapat memangkas sampel loading/rate rendah dan melakukan snap ke rate dominan. Bandingkan kolom sampel saat menilai hitch langka; rata-rata bagus masih bisa disertai event frame hilang, perpindahan sumber, atau fallback.

Arus baterai adalah sampel sensor dengan tanda/skala mengikuti adapter driver. Angka itu bukan pengukuran energi sepanjang sesi. Bukti peningkatan baterai/efisiensi membutuhkan durasi terdefinisi, workload sebanding, dan pengukuran yang sesuai di luar satu kartu telemetri.
