---
title: "Telemetry protocol"
description: "Stats transport, field names, sampling cadence, and interpretation limits."
---

`GET_STATS` and `STREAM_STATS` return `ApiResponse<StatsSnapshot>` JSON on `/dev/socket/auriya.sock`. The connection also carries plain-text greeting and stream markers. Clients must distinguish those lines from JSON. Other IPC commands can return plain text or a JSON array.

## Transport

| Request | Behavior |
| --- | --- |
| `GET_STATS` | One JSON line; default FPS window is 500 ms |
| `STREAM_STATS` | Stream with a 1000 ms default interval |
| `STREAM_STATS <ms>` | Interval clamped to 200 through 5000 ms; invalid input uses 1000 ms |
| `STOP` or `QUIT` during a stream | Sends `STREAM_STOPPED` and leaves the stream loop |

The server sends `OK AURIYA IPC` on connection and `STREAM_START` before streaming. Disconnecting or closing the input also stops a stream. For a single request from a root shell:

```sh
printf 'GET_STATS\nQUIT\n' | nc -U /dev/socket/auriya.sock
```

This prints the greeting, JSON response, and `BYE`. Parse the line beginning with `{` as JSON. The successful envelope has `status: "ok"` and a `data` object.

## Snapshot fields

| Group | Fields |
| --- | --- |
| `fps` | Nullable; `avg`, `peak`, `low_1pct`, `low_01pct`, `std_dev_ms`, `jank`, `frames` |
| `thermal` | `cpu_c`, `gpu_c`, `battery_c`, `sconfig_supported` |
| `battery` | `pct`, `current_ma`, `voltage_v`, `status`, `health` |
| `cpu` | Nullable; `load_pct`, `cores`, optional nonempty `available_governors` |
| `cpu.cores[]` | `id`, `khz`, `gov`, `cluster`, `online`, `load_pct` |
| `gpu` | Nullable; `mhz`, `load_pct`, `vendor`, optional `mem_mb` |
| `session` | `pkg`, `profile`, `active`, `is_game` |
| `daemon` | `version`, `protocol_version`, `pid`, `rss_mb`, `uptime_secs`, `active_profile`, `version_code`, `commit`, `arch`, `mod_updated_secs` |
| `binder` | `operational`, `screen_interactive`, `is_floating`, `wifi_low_latency`, `statusbar_locked`, `dnd_mode`, `refresh_rate_hz` |
| `system` | Nullable; `uptime_secs`, `ram_total_mb`, `ram_avail_mb` |
| `walt` | Omitted when unsupported; WALT status from the vendor adapter |

The current wire name is `low_01pct`. `current`, `min`, `max`, `low_0_1pct`, and `dropped_frames` are not fields of `FpsStats`.

## FPS interpretation

`avg` is the frame count divided by summed frame duration. The low fields use empirical frame-time percentiles; `std_dev_ms` is population frame-time standard deviation. `jank` counts frames slower than 1.5 times the target interval. The response clamps relevant rates to the known display limit.

When measured frame history is unavailable, stats can use a fresh sysfs reading or the daemon's cached FPS. That fallback sets average, peak, and both lows to the same value, `frames` to 1, and jank/deviation to zero. Those zeros do not establish stutter-free rendering. `fps` is null when no source supplies a reading; a monitored non-game app may still have FPS.

## Sampling and status limits

Daemon ticks publish CPU/GPU/thermal state through a blocking worker, with at most one such worker active. `GET_STATS` uses that published state and reads other snapshot inputs. Each stats stream has a separate collector that samples at its requested interval. A stream therefore does not share the daemon's CPU-load baseline.

`session.active` means a package is monitored. `session.is_game` means it is a whitelisted game session. Consumers that specifically need game state should use the latter too.

The current `BinderCard` emits `is_floating: false` and `dnd_mode: 0` as fixed values. They do not report live window/DnD state. Wi-Fi, status-bar lock, and refresh rate use cached adapter state; they are not fresh readbacks proving the vendor accepted a request. Android arm64 reports `daemon.arch` as `v8a`. Module metadata supplies the displayed version and commit when available, with source-defined fallbacks.

## FPS auto-record (app-side)

`BenchmarkRecorder` consumes `StatsParser.streamStats(1000L)` and checks the active package plus auto-record preference. It stores sampled summaries and can export CSV to `Download/auriya/`. The recording is owned by the app and does not contain every raw frame event. The manager first tries a direct `LocalSocket`, then falls back to `su` running `auriyactl stats --stream --json`.

Sources: `src/core/stats/snapshot.rs`, `src/core/stats/fps.rs`, `src/daemon/context/telemetry.rs`, `src/daemon/ipc/handlers.rs`, and `android/app/src/main/kotlin/dev/auriya/app/data/stats/`.
