---
title: "Siklus hidup modul"
description: "Cara modul dikemas, dipasang, dijalankan, diperbarui, dan dihapus."
---

## Pengemasan

`.github/actions/package-module/action.yml` menyalin template modul ke `build/release/module/`. Template konfigurasi dari `toml/*.toml` masuk ke direktori `config/`. Biner Rust disiapkan di `libs/aarch64/`, APK manajer di `libs/app/auriya-app.apk`, dan checksum biner di `checksums.sha256` di samping biner.

Aksi ini mewajibkan biner daemon. CLI atau APK yang tidak ditemukan menghasilkan peringatan. Hasilnya adalah `auriya-<version>-<commit-count>-<short-SHA>-<build_type>.zip` beserta checksum ZIP. Pengemasan rilis juga menyimpan `auriya-app.apk` terpisah. Lihat [CI/CD](/id/development/ci-cd/) untuk perilaku workflow.

## Instalasi

`module/customize.sh` memeriksa arsitektur `arm64` dan Android API 33 atau lebih baru sebelum memasang payload. Installer memeriksa checksum biner yang tersedia jika ada alat checksum, menyalin biner ke `system/bin/` modul, lalu mencoba memasang APK manajer lewat `pm install -r -d -g`.

Installer menyiapkan `settings.toml`, `gamelist.toml`, dan `blacklist.toml` di `/data/adb/.config/auriya/` hanya jika masing-masing file belum ada. Konfigurasi lama tetap tersimpan saat pembaruan. Installer mengatur izin, menerapkan aturan SELinux yang didukung, membuat symlink biner KernelSU/APatch jika direktorinya ada, lalu membersihkan payload sementara.

## Startup saat boot

`module/service.sh` menunggu `sys.boot_completed`. Jika sempat menunggu, skrip menambah jeda tiga detik. Setelah itu skrip memeriksa penanda penghapusan, menerapkan aturan SELinux, mencari biner daemon, memperbarui symlink, menghentikan instans lama, dan menghapus soket lama.

Daemon dijalankan tanpa flag konfigurasi, memakai `setsid` jika tersedia atau `nohup` sebagai cadangan. Output ditambahkan ke `/data/adb/auriya/daemon.log`. Daemon membaca jalur konfigurasi terpasang dari kode internalnya.

Skrip memeriksa keberadaan proses dan soket selama paling lama lima detik. Proses yang sudah berjalan tetapi soketnya belum siap dilaporkan terpisah. Pemeriksaan ini tidak mengirim permintaan IPC; gunakan `auriyactl ping` untuk menguji respons.

## Urutan boot dan kesiapan

<figure class="architecture-diagram sequence-diagram" tabindex="0" role="region" aria-label="Urutan boot dan kesiapan, geser untuk membaca seluruh peserta">
  <img class="diagram-light" src="/diagrams/boot-id-light.svg" width="1031" height="1087" alt="Root manager memulai service.sh untuk menunggu boot lalu menjalankan auriya. Startup Rust memeriksa root dan lock instance, memuat file, menyiapkan observer Android dan worker engine, lalu membuka IPC. Skrip memeriksa file/proses; PING klien menguji respons protokol." />
  <img class="diagram-dark" src="/diagrams/boot-id-dark.svg" width="1031" height="1087" alt="Root manager memulai service.sh untuk menunggu boot lalu menjalankan auriya. Startup Rust memeriksa root dan lock instance, memuat file, menyiapkan observer Android dan worker engine, lalu membuka IPC. Skrip memeriksa file/proses; PING klien menguji respons protokol." />
  <figcaption>Kesiapan menurut skrip dan pertukaran IPC berhasil adalah pengamatan terpisah. <a href="/diagrams/boot-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/boot-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

## Runtime dan pembaruan

`src/main.rs` memasang diagnostik panic/sinyal, memeriksa root, mengambil lock file, lalu memuat konfigurasi sebelum menyalakan engine. Engine menangani sinyal terminasi dan pembaruan modul yang disiapkan, serta melepas override sesi saat berhenti secara bersih. Aplikasi manajer bisa terhubung setelah startup; daemon dapat menyala tanpa aplikasi tersebut.

## Penghapusan

`module/uninstall.sh` mengirim TERM ke daemon, menunggu hingga lima detik, lalu memakai KILL jika perlu. Skrip menghapus `dev.auriya.app` dan `dev.auriya.app.debug` jika terpasang, soket, konfigurasi, log, symlink biner, serta file sementara yang sesuai. Pengguna diminta menunggu sampai pembersihan selesai sebelum reboot.

Ekspor rekaman atau diagnostik yang ingin disimpan sebelum menghapus modul. Penghapusan aplikasi dan `/data/adb/auriya/` menghilangkan bukti lokal yang dipakai saat mencari masalah.

## Keputusan installer dan keberhasilan parsial

Installer memvalidasi arsitektur/SDK sebelum ekstraksi dan berhenti jika payload daemon tidak ada. Verifikasi checksum membaca `checksums.sha256` atau format checksum daemon lama. Kode mencoba `sha256sum`, lalu `shasum -a 256`; tanpa keduanya, installer mencetak pesan dilewati. Checksum hilang atau pemeriksaan dilewati tidak boleh disebut verifikasi integritas selesai.

Pemasangan APK bersifat opsional pada tahap ini: kegagalan mencetak `Manager install skipped` dan modul masih bisa selesai. Penyiapan CLI bergantung pada keberadaan payload-nya. Modul yang menjalankan daemon tetapi tidak memiliki aplikasi/CLI dapat berasal dari paket tidak lengkap atau sublangkah installer, bukan kegagalan startup Rust.

Penyiapan konfigurasi mengutamakan `config/`, lalu `toml/`, kemudian root modul. Template dipindahkan hanya jika file terpasang belum ada. Ini mempertahankan kustomisasi antar-update, termasuk nilai skema lama. Installer kemudian menghapus direktori staging dan mengatur kepemilikan root serta izin executable/file.

## Kode peluncuran boot dan kesiapan

Peluncuran daemon asli di `module/service.sh` adalah:

```sh
if command -v setsid >/dev/null 2>&1; then
  setsid "$AURIYA_BIN" >> "$LOGDIR/daemon.log" 2>&1 &
else
  nohup "$AURIYA_BIN" >> "$LOGDIR/daemon.log" 2>&1 &
fi
```

`setsid` memisahkan sesi; `nohup` menjadi cadangan. Binary dicari dari jalur modul, KernelSU/APatch, `/system/bin`, lalu PATH. Skrip mencoba menerapkan SELinux dengan alat root manager tersedia dan mengabaikan error. Kehadiran file policy belum membuktikan seluruh aturan diterima.

Sebelum peluncuran, service mengirim TERM ke proses `auriya` lama, menunggu tiga pemeriksaan satu detik, lalu memakai KILL jika perlu. Ini berbeda dari jeda uninstall lima detik dan restart CLI dua detik. Kesiapan setelah peluncuran hanya memeriksa `pidof` dan file socket. Keadaan `socket pending` pun dapat membuat skrip sukses jika proses hidup. Gunakan `PING` nyata untuk kesiapan protokol.

## Pembaruan saat daemon berjalan

Watcher update modul dapat mengirim `DaemonEvent::ModuleUpdate`, yang memicu pembersihan dan keluar secara bersih agar pemasangan staged berlanjut. Installer OTA manajer yang dipisahkan melapor lewat `/data/local/tmp/auriya-ota.status` dan `auriya-ota.log`; [halaman komponen](/id/architecture/components/#pemeriksaan-dan-pemasangan-pembaruan) menjelaskan batas checksum serta masa hidup prosesnya.

APK, file modul di disk, dan proses native aktif merupakan versi berbeda sampai tahap pemasangan/restart masing-masing selesai. Bandingkan metadata daemon dan versi aplikasi setelah reboot. Update aplikasi saja tidak memasang modul root.

Saat keluar bersih, daemon mencoba memulihkan sesi/perangkat dan menandai shutdown bersih. Sinyal fatal, KILL paksa, atau restore gagal dapat menghasilkan keadaan berbeda. Guard boot berikutnya dan log membantu membedakan berhenti normal, keluar tidak bersih, serta startup gagal. Penghapusan juga mencopot data aplikasi, menghapus config/log modul dan `/data/local/tmp/auriya*`, serta symlink binary; ekspor CSV/arsip eksternal memiliki siklus sendiri.
