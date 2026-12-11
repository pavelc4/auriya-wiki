---
title: "Protokol telemetri"
description: "Transport statistik, nama field, jadwal sampel, dan batas penafsiran data."
---

`GET_STATS` dan `STREAM_STATS` mengembalikan JSON `ApiResponse<StatsSnapshot>` lewat `/dev/socket/auriya.sock`. Koneksi juga membawa sapaan serta penanda stream dalam teks biasa. Klien perlu membedakan baris tersebut dari JSON. Perintah IPC lain dapat mengembalikan teks biasa atau array JSON.

## Dari sensor ke UI dan rekaman

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Jalur data telemetri dan rekaman, geser untuk mengikuti seluruh konsumen">
  <img class="diagram-light" src="/diagrams/telemetry-id-light.svg" width="907" height="2025" alt="GET_STATS membaca publikasi telemetri tick, sedangkan setiap STREAM_STATS memiliki kolektor langsung sendiri. Frame, sesi, baterai, dan sistem membentuk snapshot JSON. StatsParser mengirimkannya ke UI, stream HUD terpisah, atau buffer sampel rekaman yang menyimpan JSON dan mengekspor CSV." />
  <img class="diagram-dark" src="/diagrams/telemetry-id-dark.svg" width="907" height="2025" alt="GET_STATS membaca publikasi telemetri tick, sedangkan setiap STREAM_STATS memiliki kolektor langsung sendiri. Frame, sesi, baterai, dan sistem membentuk snapshot JSON. StatsParser mengirimkannya ke UI, stream HUD terpisah, atau buffer sampel rekaman yang menyimpan JSON dan mengekspor CSV." />
  <figcaption>Respons telemetri adalah tampilan berbasis sampel; pemilik rekaman tetap aplikasi. <a href="/diagrams/telemetry-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/telemetry-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

Ikuti satu bacaan CPU: `/proc/stat` menyediakan counter, `TelemetryHub` menghitung delta, snapshot Rust memberi `cpu.load_pct`, JSON membawanya di `data.cpu`, lalu Kotlin memetakannya ke `Stats`. Interval frame FAS memakai broadcast internal; interval mentah tidak dikirim ke manajer dalam envelope ini. [Kontrol stream](/id/internals/ipc-protocol/#pertukaran-stream-dan-penghentian) memperlihatkan framing dan penghentian baris JSON.

## Transport

| Permintaan | Perilaku |
| --- | --- |
| `GET_STATS` | Satu baris JSON; jendela FPS default 500 ms |
| `STREAM_STATS` | Aliran dengan interval default 1000 ms |
| `STREAM_STATS <ms>` | Interval dibatasi 200 sampai 5000 ms; input tidak valid memakai 1000 ms |
| `STOP` atau `QUIT` saat streaming | Mengirim `STREAM_STOPPED` lalu keluar dari loop stream |

Server mengirim `OK AURIYA IPC` saat koneksi dibuka dan `STREAM_START` sebelum streaming. Putusnya koneksi atau ditutupnya input juga menghentikan aliran. Untuk satu permintaan dari root shell:

```sh
printf 'GET_STATS\nQUIT\n' | nc -U /dev/socket/auriya.sock
```

Output berisi sapaan, respons JSON, dan `BYE`. Baca baris yang diawali `{` sebagai JSON. Envelope sukses memiliki `status: "ok"` dan objek `data`.

## Field snapshot

| Grup | Field |
| --- | --- |
| `fps` | Nullable; `avg`, `peak`, `low_1pct`, `low_01pct`, `std_dev_ms`, `jank`, `frames` |
| `thermal` | `cpu_c`, `gpu_c`, `battery_c`, `sconfig_supported` |
| `battery` | `pct`, `current_ma`, `voltage_v`, `status`, `health` |
| `cpu` | Nullable; `load_pct`, `cores`, `available_governors` opsional jika tidak kosong |
| `cpu.cores[]` | `id`, `khz`, `gov`, `cluster`, `online`, `load_pct` |
| `gpu` | Nullable; `mhz`, `load_pct`, `vendor`, `mem_mb` opsional |
| `session` | `pkg`, `profile`, `active`, `is_game` |
| `daemon` | `version`, `protocol_version`, `pid`, `rss_mb`, `uptime_secs`, `active_profile`, `version_code`, `commit`, `arch`, `mod_updated_secs` |
| `binder` | `operational`, `screen_interactive`, `is_floating`, `wifi_low_latency`, `statusbar_locked`, `dnd_mode`, `refresh_rate_hz` |
| `system` | Nullable; `uptime_secs`, `ram_total_mb`, `ram_avail_mb` |
| `walt` | Tidak dikirim jika tidak didukung; status WALT dari adapter vendor |

Nama field saat ini adalah `low_01pct`. `current`, `min`, `max`, `low_0_1pct`, dan `dropped_frames` bukan field `FpsStats`.

## Menafsirkan FPS

`avg` adalah jumlah frame dibagi total durasi frame. Field low memakai persentil empiris waktu frame; `std_dev_ms` adalah simpangan baku populasi waktu frame. `jank` menghitung frame yang lebih lambat dari 1,5 kali interval target. Respons membatasi angka FPS terkait berdasarkan batas layar yang diketahui.

Jika riwayat frame terukur tidak tersedia, statistik dapat memakai pembacaan sysfs baru atau FPS yang disimpan daemon. Jalur cadangan mengisi rata-rata, puncak, dan kedua low dengan angka yang sama, `frames` menjadi 1, serta jank/simpangan baku menjadi nol. Angka nol itu belum membuktikan render bebas stutter. `fps` bernilai null jika tidak ada sumber yang memberi pembacaan; aplikasi biasa yang dipantau tetap bisa memiliki FPS.

## Statistik frame dan parsing

### Operasi statistik frame secara rinci

`fps_stats_compute_in_place` menerima durasi dalam detik dan mengurutkan slice dari paling lambat ke paling cepat. Input kosong atau total tidak positif menghasilkan struktur kosong bernilai nol. Rumus berikut menjelaskan perhitungan sebelum snapping:

| Field | Perhitungan |
| --- | --- |
| `avg` | `n / sum(duration_seconds)` |
| `peak` | `1 / minimum_duration`, mengikuti ceiling rate implementasi dan sedikitnya `avg` |
| `low_1pct` | Kebalikan durasi pada indeks `ceil(n * 0.01) - 1` setelah durasi diurutkan menurun |
| `low_01pct` | Kebalikan pada `ceil(n * 0.001) - 1`, dibatasi sampai `low_1pct` |
| `std_dev_ms` | Simpangan baku populasi durasi dikalikan 1000 |
| `jank` | Jumlah durasi yang lebih besar secara ketat dari `1.5 / candidate_target` |

Indeks persentil dibatasi ke slice dan kedua low dibatasi oleh rata-rata. Dengan kurang dari 100 durasi, indeks 1% umumnya memilih durasi paling lambat; persentil 0.1% membutuhkan distribusi lebih besar agar berbeda. Ini sampel batas, bukan rata-rata 1% atau 0.1% paling lambat.

Kandidat target memakai target konfigurasi lebih dulu, lalu nilai display positif, kemudian rate standar pertama yang dekat dengan rata-rata mentah. Daftar standarnya `[30, 45, 60, 90, 120, 144]`. Heuristik ceiling terpisah juga dapat memakai daftar ini. Variabel internal `physical_ceiling` bukan batas panel yang diukur secara independen.

Rata-rata di-snap ke kandidat jika selisih paling banyak 0.55 FPS, atau 1.25 FPS ketika simpangan baku paling banyak 1.8 ms. Dengan jank nol, simpangan baku paling banyak 1 ms, serta 1% low berjarak paling banyak 3.5 FPS dari rata-rata, kedua low di-snap ke rata-rata. FPS dibulatkan satu desimal dan simpangan baku dua desimal. Aturan penghalusan ini membuat respons berupa telemetri terproses, bukan daftar timing mentah.

Penyusunan statistik luar kembali membatasi rata-rata/peak/low ke nilai display dan menjaga `peak >= avg >= low_1pct >= low_01pct`. Nilai display sendiri bisa berasal dari cache atau mode didukung. [Deteksi FPS](/id/internals/fps-detection/) menjelaskan sumber input dan [Kala](/id/internals/kala-research/) menjelaskan makna penyerahan dibanding presentasi.

### Konsumen respons

Potongan `StatsModels.kt` manajer ini menerima envelope atau objek langsung untuk kompatibilitas:

```kotlin
val rootObj = JSONObject(jsonStr)
val root = rootObj.optJSONObject("data") ?: rootObj
```

FPS, GPU, atau CPU null perlu dibedakan dari nol terukur. Sebagian accessor numerik Kotlin memberi nol untuk nilai hilang, sementara field suhu/baterai nullable memeriksa keberadaan secara eksplisit. Konsumen sendiri sebaiknya tidak menyimpulkan dukungan sensor hanya dari field numerik default.

## Sampel dan batas status

Tick daemon memublikasikan CPU/GPU/suhu lewat worker blocking, paling banyak satu worker aktif. `GET_STATS` memakai status tersebut dan membaca data penyusun snapshot lainnya. Setiap stream statistik memiliki kolektor terpisah yang membaca sesuai interval permintaan. Perhitungan beban CPU stream tidak memakai baseline daemon.

`session.active` berarti ada paket yang dipantau. `session.is_game` berarti paket itu adalah sesi game terdaftar. Klien yang khusus memerlukan status game perlu memeriksa flag kedua juga.

`BinderCard` saat ini mengirim nilai tetap `is_floating: false` dan `dnd_mode: 0`. Keduanya tidak melaporkan status jendela/DnD langsung. Wi-Fi, lock status bar, dan refresh rate memakai cache adapter; nilainya bukan pembacaan baru yang membuktikan vendor menerima permintaan. Android arm64 melaporkan `daemon.arch` sebagai `v8a`. Metadata modul menyediakan versi dan commit tampilan jika tersedia, dengan nilai cadangan sesuai kode.

`GET_STATS` mengambil snapshot state terpublikasi dan input saat ini tanpa satu timestamp akuisisi sensor bersama. Kolektor live stream dapat memakai field terpublikasi ketika kelompok baru tidak tersedia. Pembacaan buffer FAS juga menunggu lock paling lama 50 ms sebelum fallback, sehingga perebutan lock dapat mengubah representasi FPS yang tersedia.

## Koleksi hardware dan satuan

`TelemetryHub` memiliki kolektor CPU, GPU, serta termal terpisah. Beban CPU berasal dari counter `/proc/stat` berturut-turut: `100 * (delta_total - delta_idle) / delta_total`, dibatasi 0 sampai 100, dengan idle mencakup iowait. Baseline agregat dan per core dipelihara sendiri. Sampel pertama menyiapkan baseline dan dapat menghasilkan nol; stream mengambil baseline sebelum menerbitkan pembacaan periodik.

Online/frekuensi/governor per core berasal dari sysfs. File online hilang dianggap true, frekuensi hilang menjadi nol, dan beban tidak tersedia dapat menjadi nol. Nilai pemulihan itu belum merupakan pengamatan hardware terverifikasi. Kelompok core mengikuti layout CPU terdeteksi/fallback.

Deteksi GPU mencoba `gpuclk` KGSL, node `cur_freq` devfreq yang cocok, `/sys/kernel/gpu/gpu_clock` Mali, lalu frekuensi GED MediaTek. Beban dapat berupa persentase atau pasangan busy/total. Clock mentah sedikitnya 10,000,000 dianggap Hz dan dibagi 1,000,000; sedikitnya 10,000 dianggap kHz dan dibagi 1000; nilai lebih kecil dianggap MHz. Ini heuristik besaran. Memori GPU opsional berasal dari pencatatan proses terpisah, bukan pembaca frekuensi ini.

Kolektor termal lebih dulu mencoba state HAL Stable AIDL cache/query, dengan suhu skin sebagai cadangan CPU. Bagian CPU/GPU hilang dapat dilengkapi sysfs. Jika jalur HAL tidak memberi nilai berguna, kolektor dapat mencoba `thermalservice` framework lalu thermal zone. Zone sysfs dikelompokkan berdasarkan awalan tipe dan suhu CPU/GPU cocok tertinggi dipilih. Pembacaan mengasumsikan milli-Celsius dan menerima nilai positif di bawah 150,000. Sumber terpilih karena itu dapat mewakili sensor fisik berbeda antarperangkat.

Field baterai dibaca saat diminta dari `/sys/class/power_supply/battery/`. Konversi arus/tegangan aslinya adalah:

```rust
let current_ma = read_i32(CURRENT_NOW_PATH).map(|ua| ua / 1000);
let voltage_v =
    read_i32(VOLTAGE_NOW_PATH).map(|uv| (uv as f32 / 1_000_000.0 * 100.0).round() / 100.0);
```

Kapasitas dibatasi 0 sampai 100. Suhu mencoba deci-Celsius jika hasil antara -20 dan 100 °C, lalu milli-Celsius jika pemeriksaan rentang gagal. Field hilang/tidak terbaca tetap opsional. Tanda arus mengikuti driver; pakai `status` untuk menafsirkan charging. Arus atau fallback suhu bukan pengukuran energi/suhu skin terkalibrasi.

## Auto-record FPS di sisi aplikasi

`BenchmarkRecorder` membaca `StatsParser.streamStats(1000L)` lalu memeriksa paket aktif dan preferensi auto-record. Aplikasi menyimpan ringkasan sampel serta dapat mengekspor CSV ke `Download/auriya/`. Rekaman dimiliki aplikasi dan tidak berisi setiap event frame mentah. Manajer mencoba `LocalSocket` langsung terlebih dahulu, lalu memakai `su` untuk menjalankan `auriyactl stats --stream --json` jika perlu.

Sumber: `src/core/stats/snapshot.rs`, `src/core/stats/fps.rs`, `src/daemon/context/telemetry.rs`, `src/daemon/ipc/handlers.rs`, dan `android/app/src/main/kotlin/dev/auriya/app/data/stats/`.

### Penyimpanan rekaman dan perhitungan ringkasan

`BenchmarkRecorder` menyimpan satu `BenchmarkSample` per snapshot yang memiliki FPS. Sampel berisi offset waktu, FPS/low/deviation/jank, beban CPU, dan suhu CPU/baterai yang tersedia. Start otomatis menyiapkan buffer; sampel berikutnya mengisinya. Finalisasi melewati buffer kosong, menghentikan foreground service, lalu menulis `benchmark_sessions.json` dalam direktori files aplikasi. Fungsi juga mencoba ekspor CSV ke `Download/auriya/`.

`computeSessionStats` di `BenchmarkModels.kt` menghitung ulang ringkasan dari nilai FPS sampel. Operasinya berbeda dari persentil frame daemon:

1. Mengutamakan sampel di atas 15 FPS, memakai semua sampel jika tidak ada yang lolos.
2. Mencari target standar dengan sedikitnya 55% sampel aktif berjarak paling banyak 3 FPS.
3. Untuk target dominan di atas 60, mencoba membuang nilai di bawah 65% target jika sedikitnya separuh sampel aktif tetap tersedia.
4. Jika jumlah nilai cukup, memangkas 5% di setiap ujung sebelum harmonic mean. Mean di-snap ke target dominan jika berjarak paling banyak 1.5 FPS.
5. Menghitung batas low dari FPS sampel terpilih dengan indeks dibulatkan, dan simpangan baku dari `1000 / sampled_fps`.

`totalJank` ringkasan adalah jumlah jank sampel maksimum yang diamati, bukan penjumlahan seluruh frame jank unik sepanjang sesi. Peak memakai rata-rata sampel maksimum, yang mungkin dibatasi ke target dominan. `low1Pct`/`low01Pct` setiap sampel diekspor, tetapi low sesi dihitung ulang dari FPS rata-rata sampel. Ringkasan sesi karena itu dapat berbeda dari field low daemon terburuk.

Repository mengurai sampel tersimpan dan menghitung ulang sebagian besar ringkasan saat dimuat. Versi aplikasi berikutnya dengan aturan ringkasan berbeda dapat mengubah tampilan ringkasan rekaman lama. CSV adalah snapshot sesi saat diekspor. Simpan file jika membutuhkan perbandingan historis dengan ringkasan awalnya.

Rekaman ini membantu membandingkan workload yang dapat diulang. Rekaman tidak menyimpan setiap frame, membuktikan akurasi presentasi, mengintegrasikan energi listrik, atau menghitung seluruh deadline display yang terlewat.
