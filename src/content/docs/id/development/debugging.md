---
title: "Debugging dan pemecahan masalah"
description: "Mengumpulkan bukti daemon, aplikasi Android, Binder, dan perangkat sebelum mengubah status."
---

## Mulai dari diagnostik baca saja

Jalankan dari terminal root pada ponsel yang bermasalah:

```sh
auriyactl doctor
auriyactl status
auriyactl fg
auriyactl config validate
```

`doctor` memeriksa IPC daemon, Binder, HAL yang tersedia, dukungan eBPF, konfigurasi, dan penanda crash. `fg` memeriksa task aktif, keanggotaan daftar game, mode GameManager, refresh rate, serta memori GPU jika tersedia. Untuk kernel atau perangkat baru, ambil juga hasil `auriyactl doctor --hw-dump` dan `auriyactl info`.

Laporan ini menggambarkan ponsel tempat perintah dijalankan. HAL, node sysfs, atau sumber FPS yang hilang bisa menunjukkan keterbatasan perangkat. Bandingkan laporan dengan fitur yang gagal.

## Log dan snapshot forensik

| Bukti | Cara membaca |
| --- | --- |
| Log daemon terbaru | `auriyactl log -n 100` |
| Mengikuti event daemon baru | `auriyactl log -f` |
| Laporan panic | `auriyactl log --crash` |
| DropBox daemon lokal | `auriyactl log --dropbox` |
| Statistik JSON langsung | `auriyactl stats --stream --json --interval-ms 1000` |
| Telemetri terminal | `auriyactl monitor`, atau `auriyactl monitor -1` untuk format baris |

File utama ada di `/data/adb/auriya/`: `daemon.log`, `crash.log`, `boot_error.log`, `alive.marker`, `signal.marker`, dan `dropbox/`. `daemon.log.old` dipakai restart CLI; `restart.log` menangkap peluncuran tersebut. Simpan file terkait sebelum restart, `log --clear`, atau menghapus modul.

Korelasi log memakai tag `run`, `sess` opsional, dan `seq`. Cocokkan tag pada event terkait, karena dua waktu yang berdekatan belum tentu berasal dari sesi sama. DropBox daemon lokal mempertahankan sepuluh laporan dan membatasi pengulangan event. Tag mencakup `DAEMON_PANIC`, `DAEMON_SIGNAL`, `DAEMON_UNCLEAN_EXIT`, `DAEMON_STALL`, `BINDER_SERVER_DIED`, `BINDER_TX_MISMATCH`, `VENDOR_CLOBBER`, `FOCUS_THRASH`, `EBPF_ATTACH_FAIL`, dan `APPLY_ERR`.

Watchdog daemon berjalan di luar Tokio. Pemeriksaan dilakukan setiap dua detik dan mencatat pekerjaan non-idle yang berlangsung lebih dari sepuluh detik, termasuk wait channel thread. Laporan membuktikan kondisi macet yang diamati, tetapi belum menjelaskan seluruh penyebabnya.

Untuk tracing tambahan, jalankan `auriyactl set-log debug`, ulangi masalah, lalu kembali ke `auriyactl set-log info`. Reload file tidak menerapkan filter logging baru.

## Aplikasi Android macet atau keluar

Aplikasi memiliki `UiWatchdog` yang hanya aktif di foreground. Pemeriksaan default berjarak dua detik dan menandai main loop yang macet setelah empat detik, dengan jeda laporan 30 detik. `UI_STALL` memuat stack thread utama serta sebagian thread lain. Laporan macet tidak dibuat saat debugger terhubung.

`ExitInfoCollector` membaca riwayat keluar Android yang baru untuk ANR, crash Java/native, low-memory kill, sinyal, pemakaian sumber daya berlebih, dan kegagalan inisialisasi. Cuplikan trace sistem dibatasi 32 KiB jika tersedia. Pemeriksaan perbedaan versi/protokol membandingkan versi aplikasi dan daemon serta protokol versi 1.

Gunakan ekspor log manajer untuk mengumpulkan bukti aplikasi bersama bukti daemon dan sistem. `LogExporter` menulis `/sdcard/Download/AuriyaLogs.tar.gz`, berisi laporan DropBox daemon/UI yang tersedia, konfigurasi, diagnostik CLI, data kernel/pstore, bukti crash/ANR Android, serta peta perangkat. Teks dari sumber tertentu disamarkan; sebagian file disalin sebagai byte. Periksa arsip sebelum membagikannya, karena penyamaran tidak mencakup semua file atau data pribadi.

Sumber diagnostik aplikasi ada di `android/app/src/main/kotlin/dev/auriya/app/util/UiWatchdog.kt`, `ExitInfoCollector.kt` pada direktori tersebut, serta `android/app/src/main/kotlin/dev/auriya/app/data/LogExporter.kt`.

## Daemon tidak terhubung

Periksa `boot_error.log`, `crash.log`, log utama, dan `logcat -s auriya`. Pastikan biner terpasang ada, proses berjalan, serta soket dibuat. Periksa penolakan SELinux jika akses gagal. Keberadaan soket saja belum membuktikan respons; `auriyactl ping` mengirim permintaan nyata.

Setelah bukti tersimpan, `auriyactl restart` menjalankan jalur stop/relaunch lokal. CLI mengganti nama log saat ini lalu menyalakan service modul. Lihat [perilaku restart](/id/reference/commands/#perilaku-restart).

## Game atau FPS tidak terdeteksi

Bandingkan `auriyactl fg` dengan `auriyactl list-games`. Periksa nama paket persis dan PID. Layar mati memaksa powersave; penghemat baterai memiliki pengecualian whitelist. Injeksi mengubah paket terpilih tetapi tidak membuat proses hidup. Hapus override tes lewat `auriyactl clear-inject`.

Periksa `auriyactl get-fps`, informasi sumber di `status`, serta diagnostik eBPF. Inisialisasi, pemasangan per PID, penerimaan frame, dan penyusunan statistik adalah tahap berbeda. Kecocokan blacklist memang menonaktifkan pemasangan. SurfaceFlinger atau sysfs bisa menyediakan FPS cadangan; persentil cadangan bukan distribusi frame terukur. Lihat [deteksi FPS](/id/internals/fps-detection/) dan [telemetri](/id/reference/stats-api/).

## Aksi layar atau game gagal

Periksa `auriyactl binder probe`, `binder display`, `binder thermal`, `get-rates`, dan diagnostik terkait. Pastikan sakelar game serta refresh rate didukung. Antrean aktuator bisa melewati perintah saat penuh, dan keberhasilan masuk antrean belum mengonfirmasi hasil pada vendor. Perintah `auriyactl binder test` tidak tersedia saat ini.

Perintah aktuator manual mengubah status perangkat. Saat menguji satu operasi, catat kondisi awal lalu pulihkan setelah selesai. Baca [referensi CLI](/id/reference/commands/) dan `--help` tiap perintah untuk format biner terpasang.

## Panduan pelaporan masalah (issue reporting guide)

Buka laporan di [GitHub Issues Auriya](https://github.com/pavelc4/auriya/issues) dengan versi aplikasi/daemon terpasang, perangkat dan SoC, Android/ROM/kernel, root manager, paket terdampak, langkah reproduksi, hasil yang diharapkan, hasil aktual, serta log terkait. Sertakan waktu/sesi masalah dan apakah masalah berulang setelah reboot bersih.

Lampirkan ekspor diagnostik yang sudah diperiksa atau cuplikan terkait. Nyatakan data yang tidak ada sebagai tidak tersedia, dan kaitkan pengukuran perangkat dengan proses pengambilan aslinya. Jangan menyalin output contoh perangkat seolah-olah berasal dari ponselmu.

## Cari batas pertama yang gagal

| Bukti | Batas yang diperiksa |
| --- | --- |
| Tidak ada proses, boot error ada | Root/instance/konfigurasi/startup |
| Proses ada, socket tidak responsif | Startup listener, izin/SELinux, atau stall task/event |
| Paket/PID salah | Pemetaan callback, injeksi, kandidat procfs, cache, dan liveness |
| Game benar, attach error | Verifikasi BPF, izin, simbol libgui, atau scope target |
| Attach berhasil, interval tidak ada | Aktivitas entry point, argumen, counter ring, tracker buffer |
| Interval ada, FPS tampilan berbeda | Filter, jendela, fallback sumber, perulangan buffer, serta snapping |
| State diminta ada, hardware berbeda | Antrean actuator, kebijakan error, vendor overwrite, dan readback |
| Hanya aplikasi macet | Stack main thread, stream/save aplikasi, lifecycle, dan bukti exit historis |

Pada Kala, `submitted`, `ring_drops`, serta `arg_read_fails` mewakili tahap berbeda. Konstruktor berhasil hanya membuktikan poller siap. Pada Binder, descriptor cocok belum membuktikan nomor transaksi atau offset benar. Pakai jalur rinci [Kala](/id/internals/kala-research/) serta [Binder](/id/internals/binder-ipc/) agar milestone tersebut tidak diperlakukan sama.

## Menafsirkan laporan watchdog dan crash

Watchdog UI mengirim ping main looper dan menunggu ping selesai. Laporan mengambil stack jika ping masih tertunda melewati ambang, dengan pengecualian sesi debugger. Ini bukan event yang sama dengan Android menyatakan ANR. Exit historis dapat memberi alasan/trace sistem setelahnya untuk dibandingkan dengan laporan aplikasi.

Watchdog daemon merekam pekerjaan non-idle yang melebihi ambang. Wait channel dapat menunjukkan lokasi thread tidur, tetapi belum menjelaskan semua sebab atau pemilik lock sebelumnya. Laporan panic dan marker sinyal juga merupakan jalur bukti terpisah. Pertahankan informasi `run`/sesi/urutan agar marker lama tidak dikaitkan ke proses baru.

Saat reproduksi, catat aksi terakhir berhasil, konfigurasi berubah, serta apakah masalah terjadi sebelum/sesudah sleep atau perpindahan aplikasi. Restart dapat mengganti/menghapus log serta mereset cache/probe sehingga gejala berubah. Simpan run pertama sebelum memakai restart sebagai pemulihan.
