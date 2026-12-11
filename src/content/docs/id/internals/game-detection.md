---
title: "Deteksi game"
description: "Callback aplikasi aktif, pencarian paket, kelayakan, dan pelacakan proses."
---

## Asal paket aktif

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Jalur identitas foreground dan game">
  <img class="diagram-light" src="/diagrams/game-id-light.svg" width="449" height="1296" alt="Callback mengisi cache identitas. Ingest mengutamakan injeksi, mencari dan memvalidasi kandidat PID, lalu mengevaluasi daya, whitelist, serta identitas sebelumnya. Pelacakan PID memicu evaluasi ulang." />
  <img class="diagram-dark" src="/diagrams/game-id-dark.svg" width="449" height="1296" alt="Callback mengisi cache identitas. Ingest mengutamakan injeksi, mencari dan memvalidasi kandidat PID, lalu mengevaluasi daya, whitelist, serta identitas sebelumnya. Pelacakan PID memicu evaluasi ulang." />
  <figcaption>Pemilihan paket, penemuan proses, dan kebijakan adalah tahap terpisah. <a href="/diagrams/game-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/game-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

`src/platform/binder/observer.rs` mendaftarkan process observer native ke Android. `src/daemon/engine/loop.rs` menerima event proses dan mencari informasi paket/PID, memakai worker blocking untuk pencarian paket. Hasilnya memperbarui `SystemStatusCache` lalu memicu tick kebijakan.

Pada tahap ingest, `INJECT <package>` lebih diutamakan daripada cache status. Jika cache tidak berisi paket, jalur Android dapat mencari task yang sedang aktif. Pencarian proses memakai `src/platform/common/procfs.rs`; game terdaftar memakai pencarian proses paket yang lebih mendalam, sedangkan aplikasi biasa yang tetap aktif bisa memakai ulang PID tervalidasi.

`CLEAR_INJECT` menghapus override. Injeksi mengubah identitas terpilih, tetapi tidak membuat proses atau menjamin PID game valid.

### Kode pemilihan dan cadangan foreground

Cabang pemilihan paket di `Daemon::ingest` adalah:

```rust
let (initial_pkg, initial_source) = match override_pkg {
    Some(pkg) => (Some(pkg), "override"),
    None => match self.status_cache.focused_package() {
        Some(pkg) => (Some(pkg), "status_cache"),
        None => (None, "none"),
    },
};
```

Jika paket belum tersedia, jalur Android mencoba `query_current_foreground_task`. Fungsi lebih dulu meminta adapter Binder `activity_task`, lalu memindai cgroup/cpuset top-app. Cadangan cgroup membaca nama proses, menolak proses sistem yang diabaikan, dan memilih kandidat dengan CPU tick kumulatif tertinggi. Hasil memakai `is_floating: false` karena tidak mempunyai geometri window.

Jalur query foreground saat ini tidak menjalankan `dumpsys`. Pembantu parsing dumpsys masih ada untuk penggunaan lain dan pengujian. Pendaftaran callback Binder dan cadangan observer 1500 ms yang terpisah dijelaskan pada [Binder native](/id/internals/binder-ipc/).

## Kelayakan dan identitas

Whitelist adalah `HashSet` nama paket persis dari `gamelist.toml`. Sesi game memerlukan paket terdaftar dan status proses yang bisa dipakai kebijakan. Penanganan blacklist dapat mencegah pemasangan eBPF secara terpisah meskipun aplikasi tetap dipantau.

`is_pid_valid` memeriksa keberadaan proses. `verify_pid_package` mencocokkan command line dengan paket yang diharapkan. Pipeline memakai pemeriksaan ini saat menggunakan kembali PID dalam cache. Pencocokan paket pada pencarian proses dan kelayakan paket di whitelist adalah operasi berbeda.

### Normalisasi nama proses Android

`parse_package_from_cmdline` membaca argumen pertama sampai NUL, membuang `:process_suffix`, memangkas whitespace, dan menolak nama kosong atau placeholder yang diawali `<`. Byte ilustrasi `com.example.game:renderer\0` menjadi `com.example.game`.

`verify_pid_package` lebih dulu membandingkan nama normalisasi. Cadangan akhirnya menerima kecocokan substring di mana pun pada command line, sehingga helper ini merupakan pencarian proses best effort, bukan pemeriksaan kepemilikan paket atau otorisasi. Whitelist tetap mencocokkan string paket secara persis.

### Mencari beberapa proses

Urutan pencarian biasa adalah cgroup top-app, cgroup foreground jika belum ada yang cocok, lalu `/proc` jika tidak ada kandidat. Layout `/dev/cpuset/` dan `/sys/fs/cgroup/` didukung. Setiap kandidat diperiksa terhadap paket dan dihapus duplikatnya.

Game terdaftar memakai varian deep, yang juga memindai `/proc` ketika cgroup memberikan kurang dari dua kandidat. Ini membantu menemukan subprocess seperti `:renderer`. Kandidat diurutkan menurun berdasarkan `utime + stime` kumulatif dari `/proc/<pid>/stat`, dan PID pertama menjadi kandidat utama. Waktu CPU kumulatif hanya heuristik peringkat; angka ini belum membuktikan proses mana yang sedang menyerahkan grafis.

Untuk aplikasi tidak terdaftar yang tidak berubah, ingest dapat memakai PID cache setelah memeriksa keberadaan dan paketnya. PID focused cache yang valid juga dapat digabung ke kandidat baru. Input kebijakan menganggap keadaan proses valid jika kandidat ada atau tracker saat ini hidup. [Evaluasi kebijakan](/id/internals/profile-scheduler/) menentukan apakah pengamatan itu mengizinkan masuk sesi, FAS, atau pemantauan.

## Masa hidup proses

`PidTracker` di `src/core/pid/tracker.rs` mencoba pidfd dan menunggu proses keluar. Jika jalur itu tidak tersedia, pelacak memeriksa `/proc` setiap 150 ms. Eventfd membangunkan pengawas saat pelacakan dihentikan. Notifikasi keluar memakai `try_send(DaemonEvent::PidExited(pid))`; tick berikutnya tetap memeriksa proses jika notifikasi gagal masuk antrean.

Event loop merespons event proses serta timer berkala. Kedatangan callback, pencarian paket, dan pekerjaan kebijakan memerlukan waktu, jadi jalur ini tidak menjamin respons tanpa latensi.

Watcher memiliki descriptor melalui `OwnedFd` dan membagikannya kepada thread lewat `Arc`. Pelepasan tracker memasang flag stop, menulis eventfd, lalu melakukan join watcher. Jika pembuatan eventfd atau thread gagal, pengamatan keluar berbasis event bisa tidak tersedia sementara pemeriksaan liveness pada tick tetap ada. Cadangan yang hanya memeriksa keberadaan lebih lemah dari identitas pidfd ketika angka PID dipakai ulang.

## Peralihan sesi

Game yang terus aktif dan memenuhi syarat memakai FAS atau pemantauan. Game yang baru dipilih memasuki profilnya. Proses hilang/tidak valid, aplikasi tidak terdaftar, atau ketiadaan aplikasi aktif memilih jalur pembersihan/default. Layar mati memilih powersave dan mengirim event keluar game; layar yang menyala kembali mereset paket sebelumnya agar game aktif masuk sesi lagi.

Lihat [urutan kebijakan](/id/internals/profile-scheduler/), [aliran data](/id/architecture/data-flow/), dan [blacklist](/id/reference/blacklist/).

## Mengikuti perpindahan lewat diagnostik

Untuk ilustrasi `com.example.game`, membuka game menghasilkan callback foreground, normalisasi paket, pencarian kandidat, kecocokan whitelist, dan `EnterGame`. Apply mencatat paket serta PID terpilih, menyelaraskan probe, lalu menerapkan konfigurasi game. Callback berikutnya dari PID lain tidak langsung menghapus game terlacak; engine memeriksa tipe event dan PID sebelumnya sebelum mencari pengganti.

Gunakan `auriyactl get-pid` dan `auriyactl status` bersama baris log `Ingest:` untuk membandingkan identitas, sumber, kandidat, flag floating, dan keadaan layar. Jika paket benar tetapi frame tidak datang, periksa pemasangan dan [Kala](/id/internals/kala-research/). Jika paket salah, perubahan tuning FPS tidak memperbaiki pemilihan foreground.

Implementasi: `src/daemon/pipeline/ingest.rs`, `src/platform/common/procfs.rs`, `src/core/pid/tracker.rs`, dan `src/daemon/engine/loop.rs` pada [Auriya `941a546`](https://github.com/pavelc4/auriya/tree/941a546af9e2383993fee3ef8066e2c889d5be6a).
