---
title: "Deteksi game"
description: "Callback aplikasi aktif, pencarian paket, kelayakan, dan pelacakan proses."
---

## Asal paket aktif

`src/platform/binder/observer.rs` mendaftarkan process observer native ke Android. `src/daemon/engine/loop.rs` menerima event proses dan mencari informasi paket/PID, memakai worker blocking untuk pencarian paket. Hasilnya memperbarui `SystemStatusCache` lalu memicu tick kebijakan.

Pada tahap ingest, `INJECT <package>` lebih diutamakan daripada cache status. Jika cache tidak berisi paket, jalur Android dapat mencari task yang sedang aktif. Pencarian proses memakai `src/platform/common/procfs.rs`; game terdaftar memakai pencarian proses paket yang lebih mendalam, sedangkan aplikasi biasa yang tetap aktif bisa memakai ulang PID tervalidasi.

`CLEAR_INJECT` menghapus override. Injeksi mengubah identitas terpilih, tetapi tidak membuat proses atau menjamin PID game valid.

## Kelayakan dan identitas

Whitelist adalah `HashSet` nama paket persis dari `gamelist.toml`. Sesi game memerlukan paket terdaftar dan status proses yang bisa dipakai kebijakan. Penanganan blacklist dapat mencegah pemasangan eBPF secara terpisah meskipun aplikasi tetap dipantau.

`is_pid_valid` memeriksa keberadaan proses. `verify_pid_package` mencocokkan command line dengan paket yang diharapkan. Pipeline memakai pemeriksaan ini saat menggunakan kembali PID dalam cache. Pencocokan paket pada pencarian proses dan kelayakan paket di whitelist adalah operasi berbeda.

## Masa hidup proses

`PidTracker` di `src/core/pid/tracker.rs` mencoba pidfd dan menunggu proses keluar. Jika jalur itu tidak tersedia, pelacak memeriksa `/proc` setiap 150 ms. Eventfd membangunkan pengawas saat pelacakan dihentikan. Notifikasi keluar memakai `try_send(DaemonEvent::PidExited(pid))`; tick berikutnya tetap memeriksa proses jika notifikasi gagal masuk antrean.

Event loop merespons event proses serta timer berkala. Kedatangan callback, pencarian paket, dan pekerjaan kebijakan memerlukan waktu, jadi jalur ini tidak menjamin respons tanpa latensi.

## Peralihan sesi

Game yang terus aktif dan memenuhi syarat memakai FAS atau pemantauan. Game yang baru dipilih memasuki profilnya. Proses hilang/tidak valid, aplikasi tidak terdaftar, atau ketiadaan aplikasi aktif memilih jalur pembersihan/default. Layar mati memilih powersave dan mengirim event keluar game; layar yang menyala kembali mereset paket sebelumnya agar game aktif masuk sesi lagi.

Lihat [urutan kebijakan](/id/internals/profile-scheduler/), [aliran data](/id/architecture/data-flow/), dan [blacklist](/id/reference/blacklist/).
