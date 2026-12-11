---
title: "Referensi perintah"
description: "Kontrol daemon, telemetri, pemeriksaan konfigurasi, dan diagnostik perangkat lewat auriyactl."
---

## Pemanggilan

```text
auriyactl [--socket <path>] <subcommand> [arguments]
```

`--socket` / `-s` memakai default `/dev/socket/auriya.sock`. Jalankan `auriyactl --help` atau `--help` pada subperintah untuk argumen biner terpasang. Perintah yang memeriksa perangkat atau konfigurasi bisa bekerja lokal tanpa memakai soket yang dipilih.

## Daemon dan profil

| Perintah | Kegunaan |
| --- | --- |
| `status` | Status daemon dan telemetri yang tersedia |
| `ping` | Memeriksa respons IPC daemon |
| `get-pid` | Memeriksa paket foreground dan PID yang dilacak |
| `enable`, `disable` | Memperbarui flag enabled pada konteks daemon |
| `reload` | Meminta pembaruan daftar game, governor balance, dan WALT lewat IPC |
| `restart` | Menghentikan dan menyalakan ulang secara lokal lewat service modul |
| `set-profile <mode>` | Memilih `fast`, `performance`, `balance`, atau `powersave` saat runtime |
| `set-governor <name>` | Mengubah governor saat ini/default balance |
| `set-fps <fps>`, `get-fps` | Mengatur target controller yang sudah ada atau memeriksa FPS |
| `get-rates` | Membaca refresh rate layar yang didukung |
| `add-game <package>`, `remove-game <package>`, `list-games` | Mengelola daftar game |
| `update-game <package>` | Mengubah `--mode`, `--fps`, `--fps-array`, `--refresh-rate`, `--governor`, atau `--dnd` |
| `walt [status\|on\|off\|auto]` | Memeriksa atau mengatur tuning WALT yang didukung |
| `thermal [status\|preset <name>\|restore]` | Memeriksa Thermal HAL / sconfig vendor, menerapkan preset, atau memulihkan nilai ROM |

Permintaan profil runtime tidak menulis ulang settings global. Lihat [reload settings](/id/reference/settings/#perilaku-reload) dan [field daftar game](/id/reference/gamelist/).

## Diagnostik dan telemetri

| Perintah | Opsi atau kegunaan |
| --- | --- |
| `doctor` | Pemeriksaan daemon, Binder, HAL, eBPF, konfigurasi, dan penanda crash |
| `doctor --hw-dump` | Laporan rinci hardware, sysfs, WALT, dan dukungan kernel |
| `fg` | Task aktif, kelayakan game, mode GameManager, refresh rate, dan memori GPU jika tersedia |
| `config [show\|validate\|path]` | Membaca konfigurasi terpasang, memvalidasi input, atau menampilkan jalur |
| `info` | Hardware/SoC dan kemampuan eBPF |
| `stats` | Satu snapshot; `--json` memberi JSON mentah, `--stream` melanjutkan aliran, `--interval-ms` mengatur interval |
| `monitor` | Tampilan langsung; `--oneline` / `-1` memberi baris, `--interval-ms` / `-i` mengatur interval |
| `log` | Log daemon terbaru; `--follow` / `-f`, `--lines` / `-n`, `--clear`, `--crash`, atau `--dropbox` |
| `list-packages` | Daftar paket terpasang |
| `set-log <level>` | Level tracing langsung: `trace`, `debug`, `info`, `warn`, atau `error` |
| `inject <package>`, `clear-inject` | Mengatur atau menghapus override aplikasi aktif untuk tes |

## Perintah Binder

`auriyactl binder` menyediakan `probe`, `display`, `thermal`, `memtrack [pid]`, `game`, `dnd`, `rate`, `wifi`, `touch`, `statusbar`, `power`, `vibrator`, `window`, `power-save`, `toast`, dan `broadcast`. Ketersediaannya bergantung pada layanan Android serta implementasi vendor. Parser saat ini tidak memiliki subperintah `binder test`.

Baca `--help` setiap perintah sebelum mengubah status. Misalnya, `binder game` menerima aksi, paket, dan nilai opsional; `binder broadcast` menerima aksi serta argumen `--extra key=value` yang dapat diulang.

## Perilaku restart

`auriyactl restart` bekerja lokal. CLI mengirim TERM, menunggu dua detik, mengirim KILL, menghapus file lama `system_status`, mengganti nama `daemon.log` menjadi `daemon.log.old`, lalu menjalankan `service.sh` dengan output ditambahkan ke `restart.log`. Handler IPC `RESTART` memiliki implementasi terpisah. Lihat [siklus hidup IPC](/id/internals/ipc-protocol/#siklus-hidup-konfigurasi).

Sumber: `src/cli/app/commands.rs`, `src/cli/app/mod.rs`, `src/cli/commands/`, dan `src/daemon/ipc/commands.rs`.

## Memilih perintah diagnostik

`get-pid` meminta `GETPID`, dengan balasan `PKG=<package> PID=<pid>` atau `None`. Untuk PID daemon sendiri, baca `daemon.pid` pada stats atau alat proses sistem operasi. `fg` mengueri deteksi foreground saat ini secara terpisah, sehingga perbedaan dengan `get-pid` dapat menunjukkan cache pipeline atau override injeksi.

| Pertanyaan | Perintah dan penafsiran |
| --- | --- |
| Apakah IPC responsif? | `ping`; file socket saja belum menjawabnya |
| Paket mana yang dipilih? | Bandingkan `fg`, `get-pid`, `status`, dan injeksi |
| Sumber FPS mana dipakai? | `status` menampilkan sumber; `stats --json` menampilkan field terproses |
| Apakah entri game tersimpan? | `list-games`, `config show`, dan `config validate` |
| Apakah layanan tersedia? | `binder probe`, lalu pembacaan khusus layanannya |
| Apakah jalur kernel/probe didukung? | `doctor`, `info`, dan log pemasangan |

Untuk pengambilan singkat, jalankan `stats --stream --json --interval-ms 1000` secara interaktif dan hentikan dengan Ctrl-C. Redirect ke file merekam JSON sampel, bukan entri ring Kala mentah. `monitor` merender telemetri terminal, tanpa membuat sesi benchmark tersimpan di manajer.

## Aksi runtime dan penyimpanan

`set-profile`, `set-governor`, `set-fps`, injeksi, perubahan filter log, serta kontrol Binder langsung memiliki masa hidup berbeda. Tick atau reload konfigurasi berikutnya bisa memilih nilai lain. Mutasi game CLI menyimpan field didukung; edit key global bebas tetap membutuhkan manajer atau editor root. Lihat [kepemilikan konfigurasi](/id/getting-started/configuration/) saat nilai kembali setelah restart.

`--socket` mengganti endpoint daemon untuk perintah socket. Opsi ini tidak mengalihkan skrip restart lokal, jalur konfigurasi, diagnostik hardware, atau panggilan Binder langsung ke perangkat lain. Periksa implementasi dan help saat mengotomasi gabungan aksi lokal serta IPC.

`config validate` mengurai settings secara ketat dan memuat daftar game tanpa pembungkus pemulihan startup. File hilang masih dapat memakai default/daftar kosong. Perintah saat ini tidak mengurai `blacklist.toml` atau membuktikan dukungan governor, target, maupun preset. `config path` menampilkan jalur blacklist dan thermal default, sementara kesalahan parsing blacklist dilaporkan log loader.
