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

### Siklus koneksi dan batas akses

`start_with_shutdown` menghapus jalur socket lama, membuka `UnixListener` Tokio, mencoba memberi mode file, lalu membuat satu task per stream yang diterima. Setiap task memisahkan sisi baca/tulis, membungkus pembaca dengan `BufReader`, dan memproses baris sampai EOF atau `QUIT`. Klien berdiri sendiri; seluruh klien tidak memakai satu stream permintaan/balasan bersama.

Listener saat ini tidak memeriksa kredensial peer atau meminta token aplikasi. Mode filesystem dan kebijakan SELinux Android menentukan siapa yang dapat terhubung. Perintah dapat mengubah keadaan perangkat milik root, sehingga socket merupakan permukaan kontrol lokal dengan hak istimewa. Pemeriksaan 256 byte dilakukan setelah `read_line` membaca dan mengalokasikan baris; ini bukan batas buffer sebelum pembacaan. Listener juga tidak menerapkan batas jumlah klien global atau timeout baca idle umum.

Untuk satu permintaan shell yang selesai secara pasti, kirim permintaan dan `QUIT` luar:

```sh
printf 'PING\nQUIT\n' | nc -U /dev/socket/auriya.sock
```

Jangan langsung menutup sisi input setelah mengirim permintaan streaming: EOF input sendiri menjadi kondisi penghentian stream. Pertahankan koneksi sampai klien menerima sampel yang dibutuhkan.

## Permintaan, dispatch, dan balasan

<figure class="architecture-diagram sequence-diagram" tabindex="0" role="region" aria-label="Urutan permintaan IPC, geser untuk membaca seluruh peserta">
  <img class="diagram-light" src="/diagrams/ipc-request-id-light.svg" width="846" height="1259" alt="Klien terhubung dan menerima sapaan, lalu mengirim SET_PROFILE PERFORMANCE untuk diperiksa dan diurai handler. Context mengambil lock profil dan memanggil helper platform. Kesalahan parser/helper membalas ERR; lock poisoned dapat menutup koneksi. QUIT luar membalas BYE." />
  <img class="diagram-dark" src="/diagrams/ipc-request-id-dark.svg" width="846" height="1259" alt="Klien terhubung dan menerima sapaan, lalu mengirim SET_PROFILE PERFORMANCE untuk diperiksa dan diurai handler. Context mengambil lock profil dan memanggil helper platform. Kesalahan parser/helper membalas ERR; lock poisoned dapat menutup koneksi. QUIT luar membalas BYE." />
  <figcaption>Satu perintah melewati `handle_client` dan `DaemonContext::set_profile`. <a href="/diagrams/ipc-request-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/ipc-request-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

Server menulis sapaan sebelum membaca perintah pertama. Klien yang langsung mengirim perintah tetap harus membaca atau mengenali sapaan tersebut. `IpcClient::connect` Rust membaca satu baris sapaan; `send` untuk satu permintaan menulis perintah, menutup sisi tulis, lalu membaca sampai EOF server. `fetchStats` Android mengirim `GET_STATS` dan `QUIT`, kemudian memilih baris pertama berbentuk objek.

Helper Android `sendCommand` saat ini hanya membaca baris server pertama. Isinya dapat berupa `OK AURIYA IPC`, yang diterima pemanggil profil karena berawalan `OK`. Sapaan tersebut bukan respons sukses khusus perintah. Saat memeriksa perubahan profil, lihat status daemon berikutnya serta settings tersimpan; helper ini belum memastikan `OK SET_PROFILE` diterima.

| Contoh permintaan | Jalur handler | Format balasan |
| --- | --- | --- |
| `PING` | `Command::Ping` | Baris teks `PONG` |
| `SET_PROFILE PERFORMANCE` | `DaemonContext::set_profile` | `OK SET_PROFILE Performance`, atau `ERR SET_PROFILE` beserta alasan |
| `GET_STATS` | `DaemonContext::build_stats_json` | Satu envelope objek JSON |
| `GET_GAMELIST` | `DaemonContext::get_gamelist` | Array JSON tanpa envelope |
| `UPDATE_GAME com.example.game mode=balance` | `DaemonContext::update_game` | Konfirmasi/error teks; paket ilustrasi harus sudah terdaftar |

Sumber: `src/cli/client.rs`, `src/daemon/ipc/handlers.rs`, `src/daemon/context/profile.rs`, dan `android/app/src/main/kotlin/dev/auriya/app/data/stats/StatsModels.kt`.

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

Protokol memisahkan token dengan whitespace, tanpa envelope permintaan JSON, ID permintaan, atau quoting bergaya shell. Kirim `UPDATE_GAME com.example.game fps_array=30,60,90`, bukan objek JSON. Paket ini hanya ilustrasi. Key update tidak dikenal diabaikan, sehingga balasan `OK` tidak memvalidasi key yang salah ketik. Bandingkan hasil `GET_GAMELIST` setelah perubahan.

## Respons status

Baris pertama `STATUS` memuat:

```text
ENABLED={bool} BINDER={OPERATIONAL|UNAVAILABLE} PACKAGES={count} OVERRIDE={option} LOG_LEVEL={level} VERSION={version} PROTOCOL={number}
```

Baris telemetri opsional melaporkan FPS/sumber, jumlah core dan beban CPU, data per core, data GPU, serta suhu CPU/GPU/baterai. Sumber FPS adalah `ebpf`, `surfaceflinger`, `sysfs`, atau `?`. `GETPID` mengembalikan paket dan PID yang dilacak, dengan `None` jika tidak ada. `PING` membalas `PONG`.

## Sakelar status dan kontrol profil

Mutasi biasanya membalas `OK` diikuti nama operasi. `ENABLE` dan `DISABLE` memperbarui flag atomik konteks. `INJECT` menetapkan override paket aktif; `CLEAR_INJECT` menghapusnya. `SETLOG` memuat ulang filter tracing. `SET_PROFILE` menerapkan profil dengan lock profil dan membalas `OK SET_PROFILE {Mode}` jika berhasil. `SET_GOVERNOR` memperbarui governor dan nilai balance tersimpan. `SET_FPS` mengubah target controller FAS yang sudah ada jika tersedia.

Perintah runtime ini tidak semuanya menyimpan setelan. Lihat [konfigurasi](/id/getting-started/configuration/) untuk pemilik file dan [penjadwalan profil](/id/internals/profile-scheduler/) untuk keputusan kebijakan berikutnya.

`SET_FPS` menunggu lock controller yang sudah ada paling lama 50 ms. Handler tetap membalas `OK SET_FPS <value>` ketika controller tidak ada atau waktu tunggu habis. `GET_FPS` memberi FPS terukur serta target controller, dengan target cadangan 60. Acknowledgement tersebut belum membuktikan controller dibuat atau cap game berubah.

## Siklus hidup konfigurasi

`RELOAD` memuat ulang daftar game, governor balance, dan status WALT, lalu mengembalikan `OK RELOADED {count}` atau error. Reload settings engine lengkap dipicu pengawas file; lihat [reload settings](/id/reference/settings/#perilaku-reload).

IPC `RESTART` mengosongkan log daemon, menjadwalkan `service.sh` di sesi baru dengan jeda, lalu menjadwalkan keluarnya proses. Jika proses baru berhasil dibuat, handler kembali tanpa balasan sehingga koneksi tertutup. Jalur ini berbeda dari [restart lokal CLI](/id/reference/commands/#perilaku-restart).

## Mutasi daftar game

`ADD_GAME`, `REMOVE_GAME`, dan `UPDATE_GAME` mengubah status bersama lalu menyimpan `gamelist.toml`. Respons berupa `OK <operation> <package>` atau `ERR` dengan operasi/alasan. `UPDATE_GAME` menerima `gov`, `dnd`, `fps`, `fps_array`, `rate`, dan `mode`; token lain diabaikan. Parser komunikasi tidak membuka semua field tipe pembaruan Rust.

`GET_GAMELIST` mengembalikan array JSON tanpa envelope. `LIST_PACKAGES` mencoba daftar paket Binder, lalu `/data/system/packages.list`, dan memformat baris `package:<name>`. Worker-nya memiliki batas respons empat detik. Lihat [penyimpanan profil game](/id/reference/gamelist/#penyimpanan).

## Aliran telemetri

`GET_STATS` mengembalikan satu envelope JSON. `STREAM_STATS` mengirim `STREAM_START`, lalu baris JSON sampai menerima `STOP`, `QUIT`, EOF, atau gagal menulis. Interval default 1000 ms dibatasi 200 sampai 5000 ms. Input interval yang bukan angka memakai 1000 ms. Perintah berhenti membalas `STREAM_STOPPED`; `QUIT` di luar loop stream membalas `BYE` dan menutup koneksi.

Lihat [telemetri](/id/reference/stats-api/) untuk field dan batas sampel. Sumber: `src/daemon/ipc/`, `src/daemon/context/`, serta `src/common/constants.rs`.

### Pertukaran stream dan penghentian

<figure class="architecture-diagram sequence-diagram" tabindex="0" role="region" aria-label="Urutan stream telemetri, geser untuk membaca seluruh peserta">
  <img class="diagram-light" src="/diagrams/ipc-stream-id-light.svg" width="853" height="1035" alt="STREAM_STATS membuat kolektor terpisah dengan baseline awal lalu mengirim baris JSON sesuai interval permintaan. STOP atau QUIT stream membalas STREAM_STOPPED dan membiarkan socket terbuka; QUIT luar berikutnya membalas BYE lalu menutup koneksi." />
  <img class="diagram-dark" src="/diagrams/ipc-stream-id-dark.svg" width="853" height="1035" alt="STREAM_STATS membuat kolektor terpisah dengan baseline awal lalu mengirim baris JSON sesuai interval permintaan. STOP atau QUIT stream membalas STREAM_STOPPED dan membiarkan socket terbuka; QUIT luar berikutnya membalas BYE lalu menutup koneksi." />
  <figcaption>Baris kontrol dan JSON memakai stream persisten yang sama. <a href="/diagrams/ipc-stream-id-light.svg">Buka diagram penuh</a>. <a href="/diagrams/ipc-stream-id.mmd">Sumber Mermaid</a>.</figcaption>
</figure>

### Keadaan stream terpisah dari keadaan perintah

Selama `handle_stream_stats`, hanya `STOP` dan `QUIT` yang menjadi kontrol. Baris lain dibaca dan diabaikan. Penghentian mengirim `STREAM_STOPPED` dan kembali ke loop perintah luar. `QUIT` di dalam stream karena itu tidak sekaligus mengirim `BYE` atau menutup sesi luar. Kirim `QUIT` lagi di loop luar atau tutup koneksi jika itu siklus yang diinginkan.

Setiap stream memiliki `TelemetryHub`, mengambil baseline awal delta CPU, lalu membuat interval Tokio dengan `MissedTickBehavior::Skip`. Pembacaan hardware dan pembuatan JSON membutuhkan waktu, sehingga interval adalah cadence yang diminta. Tick terlewat dibuang agar tidak menimbulkan burst sampel lama. Kegagalan tulis atau EOF pembaca mengakhiri stream.

Konsumen Android langsung membuka socket dengan kode berikut (potongan `StatsModels.kt`):

```kotlin
val sock = LocalSocket()
sock.connect(LocalSocketAddress(ConfigPaths.SOCKET_PATH, LocalSocketAddress.Namespace.FILESYSTEM))
```

Konsumen menulis `STREAM_STATS <interval>`, mengabaikan sapaan/marker, mengurai baris berawalan `{`, dan menjalankan flow pada `Dispatchers.IO`. Jika koneksi langsung gagal, aplikasi menjalankan `su -c` dengan `auriyactl stats --stream --json --interval-ms <interval>`. Penutupan flow mencoba `STOP`, menutup stream/socket, dan menghentikan proses cadangan. Kegagalan stream setelah koneksi berhasil tidak otomatis mencoba transport kedua dalam pemanggilan yang sama.

### Membaca balasan klien

Klien perlu memeriksa sapaan, membedakan `ERR` dari data, dan mengurai format sesuai perintah. `GET_STATS` memakai envelope objek; `GET_GAMELIST` dan query refresh didukung memakai array; `STATUS` berupa beberapa baris teks. Status JSON sendiri belum membuktikan perubahan hardware berhasil, dan snapshot stream berisi field yang diambil pada waktu berbeda.

Untuk klien sendiri, pertahankan framing baris antar-read karena stream Unix dapat memisah atau menggabungkan write. Urai balasan lengkap yang diakhiri newline, tentukan timeout/reconnect sendiri, dan periksa versi daemon/protokol sebelum mengandalkan field. Error I/O/aplikasi yang diteruskan dapat menutup handler tanpa acknowledgement terformat, sehingga EOF juga harus ditangani.
