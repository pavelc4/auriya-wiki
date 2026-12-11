---
title: "Komponen"
description: "Lokasi sumber dan tanggung jawab komponen runtime Auriya."
---

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Peta komponen">
  <img class="diagram-light" src="/diagrams/runtime-id-light.svg" width="424" height="685" alt="Manajer dan CLI memakai context socket bersama; event Android serta file memicu kebijakan daemon, FAS, dan adapter perangkat." />
  <img class="diagram-dark" src="/diagrams/runtime-id-dark.svg" width="424" height="685" alt="Manajer dan CLI memakai context socket bersama; event Android serta file memicu kebijakan daemon, FAS, dan adapter perangkat." />
  <figcaption>Tanggung jawab runtime. <a href="/diagrams/runtime-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/runtime-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

## Orkestrasi daemon

Biner `auriya` dimulai dari `src/main.rs`. Bagian ini memasang diagnostik dan pencatatan log, memeriksa akses root, mengambil lock instans, memuat konfigurasi, lalu menyalakan Binder dan engine daemon.

| Direktori | Tanggung jawab |
| --- | --- |
| `src/daemon/engine/` | Pembuatan daemon, event loop, reload setelan, status tick, dan publikasi telemetri di latar belakang |
| `src/daemon/pipeline/` | `ingest`, `decide`, `apply`, eksekusi FAS, dan worker aktuator berurutan |
| `src/daemon/context/` | Konteks IPC bersama serta handler profil, daftar game, dan telemetri |
| `src/daemon/model/` | `CurrentState`, `LastState`, `DaemonEvent`, dan konfigurasi startup |
| `src/daemon/ipc/` | Parser perintah teks, listener soket Unix, respons, dan aliran statistik |
| `src/daemon/watcher/` | Pengawas konfigurasi dan pembaruan modul yang disiapkan |
| `src/daemon/diag/` | Pemeriksaan startup, penanganan sinyal, watchdog daemon, dan event diagnostik |

Event loop memiliki `Daemon`. Handler IPC berbagi `DaemonContext` yang menyimpan lock dan referensi ke sebagian status. `CurrentState` menyimpan paket, PID, profil, FPS, dan snapshot perangkat yang dipublikasikan. Ketiganya adalah tipe terpisah dengan masa hidup serta tugas masing-masing.

## Pemrosesan inti

| Direktori | Tanggung jawab |
| --- | --- |
| `src/core/config/` | Skema settings, daftar game, blacklist, serta jalur instalasi |
| `src/core/policy/` | Evaluasi kebijakan dari snapshot sistem |
| `src/core/fas/` | Riwayat frame, pemilihan target, klasifikasi bottleneck, dan keputusan penskalaan |
| `src/core/ebpf/` | Integrasi aliran frame Kala |
| `src/core/fps/` | Pemilihan sumber FPS: eBPF, SurfaceFlinger, lalu sysfs |
| `src/core/profile/` | Pembacaan mode dan penerapan profil |
| `src/core/scaling/` | Aksi penskalaan, kemampuan platform, dan data WALT |
| `src/core/telemetry/` | Pembacaan CPU, GPU, dan baterai |
| `src/core/stats/` | `FpsStats`, `StatsSnapshot`, dan `ApiResponse<T>` |
| `src/core/status/` | Cache status sistem dan dukungan pengawas file |
| `src/core/pid/` | Pelacakan masa hidup PID |
| `src/core/logger/` | Penulisan log, konteks diagnostik, log telemetri, dan laporan DropBox |

Implementasi core saat ini juga memuat integrasi platform. Lihat [ikhtisar arsitektur](/id/architecture/overview/) saat menilai batas antarmodul.

## Adapter platform

`src/platform/binder/` terhubung ke layanan Android lewat `rsbinder`. Process observer menerima event aplikasi aktif; aktuator menangani layar, daya, Wi-Fi, DnD, rotasi, serta aksi sistem lain yang didukung. Ketersediaan Binder dan dukungan transaksi bergantung pada build Android.

`src/platform/cpu/` mengelola topologi, governor, dan batas frekuensi. `src/platform/gpu/` menangani jalur GPU yang didukung. `src/platform/thermal/` membaca sensor suhu dan `sconfig` vendor. `src/platform/vendor/` memuat deteksi SoC, lock vendor, serta tuning WALT/Snapdragon/MediaTek. `src/platform/common/` memuat akses procfs, informasi perangkat, dan tweak sistem bersama.

## Aplikasi manajer dan CLI

`android/app/` adalah aplikasi Compose (`dev.auriya.app`, dengan tambahan `.debug` untuk build debug). Aplikasi ini mengelola layar, HUD mengambang, rekaman, dan preferensi aplikasi. Model Kotlin bersama dan parser TOML ada di `android/app/src/main/kotlin/dev/auriya/shared/`. Dukungan root shell ada di `android/app/src/main/kotlin/dev/auriya/app/data/RootShell.kt`. Gradle hanya menyertakan modul `:app`.

`src/bin/auriyactl.rs` menjadi titik masuk CLI. `src/cli/app/` mendeklarasikan perintah, `executor.rs` menyalurkannya, `commands/` menjalankannya, dan `output/` memformat hasil. Sebagian perintah memakai soket daemon; sebagian lain memeriksa file atau memanggil Binder langsung. Lihat [referensi perintah](/id/reference/commands/).

### Keadaan manajer dan penulisan

`UiViewModel.kt` menyediakan settings, game, status daemon, pemilihan profil, rekaman, serta keadaan log/ekspor untuk Compose. Operasi file dan proses berjalan pada `Dispatchers.IO`. Pembaruan lebih dulu mengubah UI, lalu melakukan I/O dan mencocokkan kembali dengan telemetri daemon. Profil yang langsung terlihat dipilih karena itu bisa mendahului selesainya aksi perangkat.

Tombol profil memiliki dua efek. Tombol mengirim `SETPROFILE`, memakai CLI cadangan jika tidak mendapat acknowledgement sukses, lalu menulis settings dengan `daemon.defaultMode` dan `fas.defaultMode` diperbarui. Permintaan `set-profile` dari CLI saja tidak melakukan penulisan file tersebut. Editor settings/game juga menserialisasi model, memanggil `RootShell.writeText`, lalu meminta reload CLI.

Bagian save settings asli memuat:

```kotlin
val content = TomlParser.serializeSettings(newSettings)
RootShell.writeText(ConfigPaths.SETTINGS_FILE, content)
RootShell.exec("${ConfigPaths.AURIYACTL_BIN} reload")
```

`RootShell` membungkus libsu. `hasRoot()` dapat membuka shell baru dan memunculkan prompt; `hasCachedRoot()` hanya memeriksa shell yang sudah ada. Penulis file memakai jalur sementara unik, lalu menjalankan `mv` dan `chmod 0644`. Exception ditangkap, tetapi `run()` mengembalikan stdout tanpa meneruskan exit code shell, sehingga boolean penulis saja belum memverifikasi penyimpanan. Baca kembali file saat menyelidiki save yang gagal.

### Telemetri, HUD, dan rekaman

`StatsParser` mengutamakan `LocalSocket` dan memakai proses CLI root jika koneksi langsung gagal. Parser mengubah baris JSON menjadi model Kotlin, sementara `BenchmarkRecorder` membagikan statistik terbaru sebagai `StateFlow`. [Protokol telemetri](/id/reference/stats-api/) menjelaskan nilai null/default serta rumus ringkasan rekaman.

`OverlayService` memiliki window mengambang dan siklusnya. Interval stream dibatasi 200 sampai 5000 ms. Service melewati sampling aktif ketika tidak ada metrik dinyalakan, menyusun tampilan dari setiap snapshot, dan menerbitkan nilai yang berubah ke flow UI. Untuk sebagian data CPU hilang, service dapat membaca procfs tambahan. HUD adalah fitur aplikasi dan dapat berhenti terpisah dari daemon.

`BenchmarkRecordingService` menjaga notifikasi foreground selama buffer direkam. Perekaman otomatis mengikuti paket terpantau dan `AutoRecordPrefs`; `AppPrefs`, `OverlayPrefs`, preferensi tema, serta rekaman terpisah dari TOML daemon. Penghapusan aplikasi dapat menghapus rekaman/preferensi privat, sedangkan CSV ekspor memiliki siklus penyimpanan sendiri.

### Pemeriksaan dan pemasangan pembaruan

`data/update/OtaUpdateManager.kt` meminta API latest release GitHub, lalu raw `update.json` jika API gagal atau tidak dapat diurai. Metadata disimpan di memori selama 15 menit; pemeriksaan otomatis memakai cooldown dua jam dan prompt dapat ditunda 24 jam. Metadata modul terpasang dibaca dengan root hanya jika diizinkan; versi aplikasi menjadi cadangan.

Pemasangan modul mengunduh file `.part` di cache aplikasi, menjadikannya file lengkap, lalu membandingkan SHA-256 ketika aset checksum yang dapat dipakai berhasil diambil dan diurai. Aset tidak ada, pengambilan gagal, atau hash harapan tidak dapat diurai membuat kode saat ini melewati perbandingan. Ini verifikasi opsional, bukan pemeriksaan tanda tangan yang selalu terjadi.

Aplikasi mendeteksi installer KernelSU, APatch, atau Magisk, menyiapkan ZIP di `/data/local/tmp/auriya-ota.zip`, lalu menjalankan pemasangan terpisah. Pemisahan diperlukan karena installer modul dapat mengganti APK aplikasi selama prosesnya sendiri. File status/log melaporkan hasil; sukses meminta reboot. Pemasangan APK saja membuka package installer Android melalui URI FileProvider. Pembaruan APK UI saja maupun unduhan ZIP tidak mengganti kode daemon aktif sebelum pembaruan/restart daemon sendiri.

### Presence Discord dan diagnostik aplikasi

`DiscordPresenceService` adalah foreground service opsional untuk presence game dan preview eksplisit. Service menyusun activity dari label game, mode, waktu mulai, serta preferensi, mengirimnya lewat `DiscordGatewaySession`, dan mencari aset bila diperlukan. Counter generasi mencegah hasil pencarian aset lama memperbarui sesi baru. Keluar memakai jeda dua detik sebelum menghapus activity dan memutus koneksi. Kredensial/client ID hilang, preferensi nonaktif, gangguan jaringan, atau batas foreground service Android dapat menghentikan presence terpisah dari optimasi game.

`DiscordAuthManager`, kode gateway/protokol, dan resolusi aset ada di `android/app/src/main/kotlin/dev/auriya/app/discord/`. Integrasi Discord memakai jaringan; IPC daemon lokal biasa tidak memerlukan integrasi ini. Jangan mengekspor bahan autentikasi sebagai output diagnostik.

`UiWatchdog`, `ExitInfoCollector`, `UiDropboxStore`, dan `LogExporter` mengumpulkan stall aplikasi, catatan keluar Android, serta arsip diagnostik. Komponen ini terpisah dari watchdog daemon native. Lihat [debugging](/id/development/debugging/) untuk ambang, isi arsip, dan batasnya.
