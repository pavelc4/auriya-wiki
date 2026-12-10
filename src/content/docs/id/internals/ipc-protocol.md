---
title: "Protokol IPC"
description: "Format perintah teks, respons biasa, aliran statistik, dan perintah yang didukung."
---

## Transport

Daemon membuka `/dev/socket/auriya.sock` sebagai soket stream Unix dan mencoba memberi mode `0666`. Kebijakan SELinux Android tetap memengaruhi akses. Server mengirim `OK AURIYA IPC\n` saat koneksi dibuka. Kirim satu perintah teks UTF-8 per baris baru. Token perintah peka huruf besar/kecil; sebagian nilai argumen dinormalisasi.

Setelah spasi tepi dihapus, perintah yang lebih panjang dari 256 byte dibalas `ERR input too long`. Pemeriksaan ini terjadi setelah baris dibaca. Perintah tidak dikenal dibalas `ERR unknown command (try HELP)`. Satu koneksi dapat membawa beberapa perintah.

```text
OK AURIYA IPC
PING
PONG
QUIT
BYE
```

Contoh ini menunjukkan pertukaran pesan: klien mengirim `PING` dan `QUIT`; server mengirim baris lainnya.

## Tata bahasa perintah dan alias

| Perintah | Alias atau format lain | Argumen |
| --- | --- | --- |
| `HELP` | `?` | Tidak ada |
| `PING`, `STATUS`, `ENABLE`, `DISABLE`, `RELOAD`, `RESTART`, `QUIT` | Token yang sama | Tidak ada |
| `GETPID` | `GET_PID` | Tidak ada |
| `SETLOG` | `SET_LOG` | `TRACE`, `DEBUG`, `INFO`, `WARN`, atau `ERROR` |
| `INJECT` | Token yang sama | Paket |
| `CLEAR_INJECT` | `CLEARINJECT` | Tidak ada |
| `SET_PROFILE` | `SETPROFILE` | `PERFORMANCE`, `BALANCE`, `POWERSAVE`, `FAST`; alias `1`, `2`, `3`, `4`, dan `FAS` untuk Fast |
| `SET_GOVERNOR` | `SETGOVERNOR` | Nama governor |
| `SET_FPS` | `SETFPS` | Bilangan tanpa tanda |
| `GET_FPS` | `GETFPS` | Tidak ada |
| `GET_SUPPORTED_RATES` | `GETRATES` | Tidak ada |
| `GET_STATS` | `GETSTATS` | Tidak ada |
| `STREAM_STATS` | `STREAMSTATS` | Interval opsional dalam ms |
| `ADD_GAME` | `ADDGAME` | Paket |
| `REMOVE_GAME` | `REMOVEGAME` | Paket |
| `UPDATE_GAME` | `UPDATEGAME` | Paket diikuti token `key=value` yang didukung |
| `GET_GAMELIST` | `GETGAMELIST` | Tidak ada |
| `LIST_PACKAGES` | `LISTPACKAGES` | Tidak ada |
| `WALT STATUS` | `WALT_STATUS` | Tidak ada |
| `WALT ON` | `WALT ENABLE`, `WALT_ENABLE` | Tidak ada |
| `WALT OFF` | `WALT DISABLE`, `WALT_DISABLE` | Tidak ada |
| `WALT AUTO` | `WALT_AUTO` | Tidak ada |

`HELP` bawaan hanya memuat sebagian daftar. `Command::from_str` di `src/daemon/ipc/commands.rs` menentukan format yang diterima.

## Respons status

Baris pertama `STATUS` memuat:

```text
ENABLED={bool} BINDER={OPERATIONAL|UNAVAILABLE} PACKAGES={count} OVERRIDE={option} LOG_LEVEL={level} VERSION={version} PROTOCOL={number}
```

Baris telemetri opsional melaporkan FPS/sumber, jumlah core dan beban CPU, data per core, data GPU, serta suhu CPU/GPU/baterai. Sumber FPS adalah `ebpf`, `surfaceflinger`, `sysfs`, atau `?`. `GETPID` mengembalikan paket dan PID yang dilacak, dengan `None` jika tidak ada. `PING` membalas `PONG`.

## Sakelar status dan kontrol profil

Mutasi biasanya membalas `OK` diikuti nama operasi. `ENABLE` dan `DISABLE` memperbarui flag atomik konteks. `INJECT` menetapkan override paket aktif; `CLEAR_INJECT` menghapusnya. `SETLOG` memuat ulang filter tracing. `SET_PROFILE` menerapkan profil dengan lock profil dan membalas `OK SET_PROFILE {Mode}` jika berhasil. `SET_GOVERNOR` memperbarui governor dan nilai balance tersimpan. `SET_FPS` mengubah target controller FAS yang sudah ada jika tersedia.

Perintah runtime ini tidak semuanya menyimpan setelan. Lihat [konfigurasi](/id/getting-started/configuration/) untuk pemilik file dan [penjadwalan profil](/id/internals/profile-scheduler/) untuk keputusan kebijakan berikutnya.

## Siklus hidup konfigurasi

`RELOAD` memuat ulang daftar game, governor balance, dan status WALT, lalu mengembalikan `OK RELOADED {count}` atau error. Reload settings engine lengkap dipicu pengawas file; lihat [reload settings](/id/reference/settings/#perilaku-reload).

IPC `RESTART` mengosongkan log daemon, menjadwalkan `service.sh` di sesi baru dengan jeda, lalu menjadwalkan keluarnya proses. Jika proses baru berhasil dibuat, handler kembali tanpa balasan sehingga koneksi tertutup. Jalur ini berbeda dari [restart lokal CLI](/id/reference/commands/#perilaku-restart).

## Mutasi daftar game

`ADD_GAME`, `REMOVE_GAME`, dan `UPDATE_GAME` mengubah status bersama lalu menyimpan `gamelist.toml`. Respons berupa `OK <operation> <package>` atau `ERR` dengan operasi/alasan. `UPDATE_GAME` menerima `gov`, `dnd`, `fps`, `fps_array`, `rate`, dan `mode`; token lain diabaikan. Parser komunikasi tidak membuka semua field tipe pembaruan Rust.

`GET_GAMELIST` mengembalikan array JSON tanpa envelope. `LIST_PACKAGES` mencoba daftar paket Binder, lalu `/data/system/packages.list`, dan memformat baris `package:<name>`. Worker-nya memiliki batas respons empat detik. Lihat [penyimpanan profil game](/id/reference/gamelist/#penyimpanan).

## Aliran telemetri

`GET_STATS` mengembalikan satu envelope JSON. `STREAM_STATS` mengirim `STREAM_START`, lalu baris JSON sampai menerima `STOP`, `QUIT`, EOF, atau gagal menulis. Interval default 1000 ms dibatasi 200 sampai 5000 ms. Input interval yang bukan angka memakai 1000 ms. Perintah berhenti membalas `STREAM_STOPPED`; `QUIT` di luar loop stream membalas `BYE` dan menutup koneksi.

Lihat [telemetri](/id/reference/stats-api/) untuk field dan batas sampel. Sumber: `src/daemon/ipc/`, `src/daemon/context/`, serta `src/common/constants.rs`.
