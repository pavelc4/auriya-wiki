---
title: "Aliran data"
description: "Permintaan kontrol, event aplikasi aktif, reload konfigurasi, dan pembacaan telemetri."
---

## Peta komunikasi

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Peta komunikasi, geser mendatar untuk mengikuti seluruh koneksi">
  <img class="diagram-light" src="/diagrams/exchange-id-light.svg" width="1289" height="1863" alt="Perintah teks aplikasi dan CLI melewati socket Unix. Perubahan TOML mencapai watcher dan engine. Callback Android, permintaan actuator, interval Kala, bacaan hardware, serta balasan JSON memakai koneksi terpisah dengan label data." />
  <img class="diagram-dark" src="/diagrams/exchange-id-dark.svg" width="1289" height="1863" alt="Perintah teks aplikasi dan CLI melewati socket Unix. Perubahan TOML mencapai watcher dan engine. Callback Android, permintaan actuator, interval Kala, bacaan hardware, serta balasan JSON memakai koneksi terpisah dengan label data." />
  <figcaption>Label panah menunjukkan data yang melewati setiap batas. <a href="/diagrams/exchange-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/exchange-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

| Batas | Data dikirim | Penerima dan hasil |
| --- | --- | --- |
| Klien ke socket Unix | Token perintah UTF-8 diakhiri newline | Handler per klien mengurai `Command` dan memanggil metode context |
| Socket kembali ke klien | Sapaan, konfirmasi/error teks, objek/array JSON, atau marker stream | CLI memformat respons; Kotlin mengurai baris data yang diharapkan |
| Android ke observer | Parcel callback Binder berisi PID, UID, dan field foreground/proses | Stub mengirim `ProcessEvent`; engine mencari paket lalu tick |
| Pipeline ke actuator | `ActuatorCmd` | Worker FIFO memanggil adapter layanan; antrean penuh dapat membuang permintaan |
| Pipeline ke worker Kala | PID Attach/Detach beserta pengirim balasan oneshot | Worker memiliki resource probe dan mengirim hasil pemasangan |
| Kala ke konsumen | `Duration` melalui channel broadcast | Cursor FPS dan FAS terpisah; Auriya sudah melepas PID sumber pada batas ini |
| Direktori TOML ke daemon | Notifikasi perubahan file beserta settings/daftar terurai | Watcher/engine memperbarui status live didukung dan mengevaluasi kebijakan |
| Telemetri ke manajer | Baris JSON `ApiResponse<StatsSnapshot>` | `Stats` Kotlin mengisi UI, HUD, dan rekaman sampel |

Permintaan socket memanggil metode context bersama secara langsung. Evaluasi sesi otomatis menjadi pekerjaan event loop engine. Mengirim `SET_PROFILE` tidak mengantrekan tick pipeline engine baru atau menyimpan setelan dengan sendirinya. [Urutan IPC](/id/internals/ipc-protocol/#permintaan-dispatch-dan-balasan) memperlihatkan perbedaannya.

## Permintaan kontrol

Aplikasi manajer dan CLI terhubung ke `/dev/socket/auriya.sock`. Server menyapa setiap koneksi dengan `OK AURIYA IPC`. Permintaan berupa teks yang diakhiri baris baru, misalnya `STATUS` atau `GET_STATS`. Balasan bergantung pada perintah: teks biasa untuk status dan konfirmasi, JSON untuk data terstruktur.

<figure class="architecture-diagram sequence-diagram" tabindex="0" role="region" aria-label="Urutan permintaan statistik, geser untuk membaca seluruh peserta">
  <img class="diagram-light" src="/diagrams/stats-id-light.svg" width="643" height="429" alt="Handler IPC menyapa klien. Klien mengirim GET_STATS, handler membaca keadaan bersama dan membalas snapshot JSON, lalu QUIT dibalas BYE." />
  <img class="diagram-dark" src="/diagrams/stats-id-dark.svg" width="643" height="429" alt="Handler IPC menyapa klien. Klien mengirim GET_STATS, handler membaca keadaan bersama dan membalas snapshot JSON, lalu QUIT dibalas BYE." />
  <figcaption>Framing satu permintaan. <a href="/diagrams/stats-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/stats-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

`GET_STATS` menyusun respons dari status CPU/GPU/suhu yang dipublikasikan, data baterai, dan sumber FPS. `STREAM_STATS` membuat kolektor telemetri sendiri dan membaca sesuai interval permintaan. Kedua jalur memiliki jadwal sampel berbeda; menaikkan frekuensi klien tidak mempercepat timer kebijakan daemon.

## Event aplikasi aktif dan kebijakan

`ProcessObserver` menerima callback perpindahan aplikasi aktif dan kematian proses dari Android. `engine/loop.rs` mencari informasi paket/PID, memperbarui `SystemStatusCache`, lalu memicu tick. Pencarian paket yang blocking dijalankan lewat `spawn_blocking`.

Pipeline membaca status daya dan identitas aplikasi, memvalidasi proses paket, mengevaluasi `PolicyEngine`, lalu menerapkan keputusan. Saat masuk game, daemon dapat memasang probe Kala, menerapkan profil, dan mengantrekan aksi Binder yang didukung. Keluarnya PID, perpindahan aplikasi, dan suspensi memicu pembersihan atau keputusan kebijakan baru.

Ada dua jenis event dengan peran terpisah. `ProcessEvent` Binder lewat channel observer. `DaemonEvent` internal membawa `PidExited`, `ForegroundChanged { pid, uid, foreground }`, atau `ModuleUpdate`. Varian foreground tersebut tidak membawa nama paket yang sudah ditemukan.

## Publikasi telemetri

Setiap tick daemon mengosongkan cache sampel FPS-nya. Pemakai pertama membaca `FpsMeter`; pemakai berikutnya memakai hasil yang sama. `publish_telemetry` menulis status sesi saat ini, lalu memulai satu pekerjaan pembacaan perangkat yang blocking jika layar menyala dan pekerjaan sebelumnya sudah selesai. Pekerjaan ini memublikasikan snapshot CPU/GPU/suhu dan dapat menambahkan penggunaan memori GPU proses.

`STREAM_STATS` memakai `TelemetryHub` terpisah, mengambil sampel awal sebelum streaming, dan melewati tick timer yang tertinggal. Loop-nya membaca perangkat secara langsung. Jalur ini berbeda dari worker latar belakang yang memublikasikan telemetri tick daemon.

## Konfigurasi dan penyimpanan

| Data | Jalur di dalam sistem |
| --- | --- |
| Setelan global | Aplikasi atau edit file, `settings.toml`, pengawas konfigurasi, `Daemon::reload_settings` |
| Profil game | Edit aplikasi/file atau mutasi IPC yang didukung, `gamelist.toml`, `Arc<GameList>` bersama, pembaruan whitelist |
| Blacklist | `blacklist.toml` dan penanganan konfigurasinya; lihat [referensi blacklist](/id/reference/blacklist/) |
| Statistik langsung | Status runtime dan kolektor, `StatsSnapshot`, respons JSON lewat soket |
| Rekaman | Aplikasi membaca statistik lalu menyimpan rekaman di penyimpanannya sendiri |

Template repositori ada di `toml/`. Instalasi menyiapkan `/data/adb/.config/auriya/` tanpa menimpa file yang sudah ada. Penyimpanan daftar game menulis file sementara lalu mengganti nama file tersebut. Log dan diagnostik juga memakai disk, jadi transport soket bukan berarti seluruh sistem bebas I/O disk.

Sumber: `src/daemon/engine/loop.rs`, `src/daemon/engine/mod.rs`, `src/daemon/pipeline/`, `src/daemon/context/telemetry.rs`, dan `src/daemon/ipc/handlers.rs`. Lihat [protokol IPC](/id/internals/ipc-protocol/) serta [referensi telemetri](/id/reference/stats-api/) untuk format komunikasi.

## Alur lengkap masuk game

1. Android melaporkan PID/UID foreground melalui `IProcessObserver`, atau observer cadangan menemukan paket berubah.
2. Engine mencari identitas paket dan memperbarui cache status. Ingest mencari kandidat proses serta daya; injeksi eksplisit diutamakan.
3. Kebijakan memeriksa layar, keberadaan foreground, battery saver, whitelist, paket sebelumnya, dan validitas proses sesuai urutan.
4. `EnterGame` menerapkan profil dasar dan keadaan sesi. Aksi Android didukung masuk antrean actuator; perintah pemasangan probe masuk worker eBPF terpisah.
5. Record kernel Kala melewati ring/tracker menuju broadcast durasi bersama. FAS dan meter FPS membacanya dengan cursor terpisah.
6. Daemon memublikasikan keadaan sesi dan hardware. Klien statistik menyusun JSON, kemudian manajer/HUD/recorder membacanya.

Tahap tersebut dapat bertumpang tindih dengan kolektor dan permintaan masuk. Sampel statistik bukan acknowledgement seluruh aksi game antrean sudah selesai. [Halaman Binder](/id/internals/binder-ipc/) dan [Kala](/id/internals/kala-research/) memuat kode callback serta probe sebenarnya.

## Tekanan antrean dan scheduling

Callback Binder memakai pengiriman tanpa menunggu agar engine lambat tidak menahan thread callback terus-menerus. Pilihan ini membatasi memori dengan risiko kehilangan event saat penuh. Watch layar/suhu mempertahankan keadaan terbaru. FIFO actuator mempertahankan urutan perintah diterima. Broadcast menjaga posisi konsumsi terpisah sampai pelanggan melewati kapasitas.

Setiap mekanisme memiliki sinyal pemulihan berbeda: event proses hilang dapat diselaraskan oleh tick berikutnya, konsumen frame tertinggal mencatat kehilangan, dan permintaan actuator dibuang tidak memiliki acknowledgement per perintah. Klien stream yang membaca lambat dapat menahan write-nya sendiri, sementara task klien lain dan engine memiliki scheduling sendiri.

## Perubahan file dan konsistensi

Save manajer dan mutasi IPC memiliki jalur berbeda. Edit manajer menserialisasi model file melalui libsu, lalu meminta reload. Mutasi game IPC mengubah data daemon bersama dan menyimpan lewat rename file sementara Rust. Watcher direktori menerbitkan daftar baru dan memaksa evaluasi identitas ulang.

Tidak ada transaksi antarproses yang mencakup UI, isi file, memori daemon, serta hardware. Save gagal dapat membuat nilai UI optimistis berbeda dari penyimpanan. Aksi perangkat gagal setelah save valid dapat membuat file benar sementara perilaku diminta tidak ada. Cari batas pertama tempat nilai yang diamati mulai berbeda.
