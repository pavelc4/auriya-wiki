---
title: "Telemetry protocol"
description: "Stats transport, field names, sampling cadence, and interpretation limits."
---

`GET_STATS` and `STREAM_STATS` return `ApiResponse<StatsSnapshot>` JSON on `/dev/socket/auriya.sock`. The connection also carries plain-text greeting and stream markers. Clients must distinguish those lines from JSON. Other IPC commands can return plain text or a JSON array.

## From sensor to UI and recording

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Telemetry and recording data path, scroll to follow all consumers">
  <img class="diagram-light" src="/diagrams/telemetry-en-light.svg" width="931" height="2025" alt="GET_STATS reads published tick telemetry while each STREAM_STATS has its own live collector. Frame, session, battery, and system inputs join JSON snapshots. StatsParser delivers them to UI, a separate HUD stream, or sampled recording buffers that persist JSON and export CSV." />
  <img class="diagram-dark" src="/diagrams/telemetry-en-dark.svg" width="931" height="2025" alt="GET_STATS reads published tick telemetry while each STREAM_STATS has its own live collector. Frame, session, battery, and system inputs join JSON snapshots. StatsParser delivers them to UI, a separate HUD stream, or sampled recording buffers that persist JSON and export CSV." />
  <figcaption>The telemetry response is a sampled view; recording ownership stays in the app. <a href="/diagrams/telemetry-en-light.svg">Open full diagram</a>. <a href="/diagrams/telemetry-en.mmd">Mermaid source</a>.</figcaption>
</figure>

Follow one CPU reading: `/proc/stat` supplies counters, `TelemetryHub` computes deltas, the Rust snapshot exposes `cpu.load_pct`, JSON carries it under `data.cpu`, and Kotlin maps that field into `Stats`. FAS frame intervals travel on an internal broadcast instead; raw intervals are not streamed to the manager in this envelope. [Stream control](/internals/ipc-protocol/#stream-exchange-and-stop) shows how the JSON lines are framed and stopped.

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

## Frame statistics and parsing

### Exact frame-statistic operations

`fps_stats_compute_in_place` receives durations in seconds and sorts the supplied slice from slowest to fastest. Empty input or a nonpositive total returns the all-zero empty structure. The following formulas describe the unsnapped calculation:

| Field | Calculation |
| --- | --- |
| `avg` | `n / sum(duration_seconds)` |
| `peak` | `1 / minimum_duration`, subject to the implementation's rate ceiling and at least `avg` |
| `low_1pct` | Reciprocal of the duration at index `ceil(n * 0.01) - 1` in descending duration order |
| `low_01pct` | Reciprocal at `ceil(n * 0.001) - 1`, capped at `low_1pct` |
| `std_dev_ms` | Population standard deviation of durations, multiplied by 1000 |
| `jank` | Count of durations strictly greater than `1.5 / candidate_target` |

Percentile indices are bounded to the slice, and both lows are capped by the average. With fewer than 100 durations, the 1% index generally selects the slowest duration; a 0.1% percentile needs a much larger distribution to differ. These are boundary samples, not an average of the slowest 1% or 0.1%.

The candidate target uses the configured target first, then a positive display value, then the first standard rate near the raw mean. The standard list is `[30, 45, 60, 90, 120, 144]`. A separate ceiling-selection heuristic can also use that list. Its internal `physical_ceiling` variable is not an independently measured panel limit.

The average snaps to the candidate when within 0.55 FPS, or within 1.25 FPS when deviation is at most 1.8 ms. With zero jank, deviation at most 1 ms, and a 1% low within 3.5 FPS of average, both lows snap to average. FPS values round to one decimal and deviation to two decimals. These smoothing rules mean the response is processed telemetry, not an unmodified list of timings.

The outer stats assembly additionally caps average/peak/lows at its display value and enforces `peak >= avg >= low_1pct >= low_01pct`. The display value itself can be cached or derived from supported modes. [FPS detection](/internals/fps-detection/) explains the input sources and [Kala](/internals/kala-research/) explains submission-versus-presentation semantics.

### A response consumer

This excerpt from the manager's `StatsModels.kt` accepts either an envelope or a bare object for compatibility:

```kotlin
val rootObj = JSONObject(jsonStr)
val root = rootObj.optJSONObject("data") ?: rootObj
```

Null FPS, GPU, or CPU must remain distinguishable from a measured zero. Some Kotlin numeric accessors default absent values to zero, while nullable temperature/battery fields check presence explicitly. A custom consumer should not infer sensor support solely from a defaulted numeric field.

## Sampling and status limits

Daemon ticks publish CPU/GPU/thermal state through a blocking worker, with at most one such worker active. `GET_STATS` uses that published state and reads other snapshot inputs. Each stats stream has a separate collector that samples at its requested interval. A stream therefore does not share the daemon's CPU-load baseline.

`session.active` means a package is monitored. `session.is_game` means it is a whitelisted game session. Consumers that specifically need game state should use the latter too.

The current `BinderCard` emits `is_floating: false` and `dnd_mode: 0` as fixed values. They do not report live window/DnD state. Wi-Fi, status-bar lock, and refresh rate use cached adapter state; they are not fresh readbacks proving the vendor accepted a request. Android arm64 reports `daemon.arch` as `v8a`. Module metadata supplies the displayed version and commit when available, with source-defined fallbacks.

`GET_STATS` takes a snapshot of published state and other current inputs; it has no common sensor-acquisition timestamp. A stream's live collector can fall back to published fields if a fresh group is unavailable. Reading the FAS buffer also waits at most 50 ms for its lock before falling back, so lock contention can change the available FPS representation.

## Hardware collection and units

`TelemetryHub` owns separate CPU, GPU, and thermal collectors. CPU load comes from successive `/proc/stat` counters: `100 * (delta_total - delta_idle) / delta_total`, clamped between 0 and 100, with idle including iowait. Aggregate and per-core baselines are maintained independently. A first sample establishes those baselines and can report zero; the stream primes the collector before publishing periodic readings.

Per-core online/frequency/governor values come from sysfs. A missing online file defaults to true, a missing frequency defaults to zero, and missing load can be zero. Those recovery values should not be interpreted as verified hardware observations. Core grouping comes from the detected/fallback CPU layout.

GPU discovery tries KGSL `gpuclk`, matching devfreq `cur_freq` nodes, Mali's `/sys/kernel/gpu/gpu_clock`, then MediaTek GED frequency. Load can be a percentage or a busy/total pair. Raw clock values at least 10,000,000 are treated as Hz and divided by 1,000,000; values at least 10,000 are treated as kHz and divided by 1000; smaller values are treated as MHz. This is a magnitude heuristic. Optional GPU memory comes from separate process accounting rather than this frequency reader.

Thermal collection first tries cached/queried Stable AIDL HAL state, with skin temperature as a CPU fallback. Missing CPU/GPU parts can be filled from sysfs. If that HAL path provides no usable values, the collector can try framework `thermalservice`, then thermal zones. Sysfs zones are classified by type prefixes and the highest matching CPU/GPU temperatures are selected. Zone readings assume milli-Celsius and accept positive values below 150,000. The selected source can therefore represent different physical sensors across devices.

Battery fields are read on demand under `/sys/class/power_supply/battery/`. The actual current/voltage conversion is:

```rust
let current_ma = read_i32(CURRENT_NOW_PATH).map(|ua| ua / 1000);
let voltage_v =
    read_i32(VOLTAGE_NOW_PATH).map(|uv| (uv as f32 / 1_000_000.0 * 100.0).round() / 100.0);
```

Capacity is clamped to 0 through 100. Temperature tries deci-Celsius first if the result is between -20 and 100 °C, then milli-Celsius if that range check fails. Missing/unparseable fields remain optional. Current sign is driver-dependent; use `status` to interpret charging. A reported current or a temperature fallback is not a calibrated energy or skin-temperature measurement.

## FPS auto-record (app-side)

`BenchmarkRecorder` consumes `StatsParser.streamStats(1000L)` and checks the active package plus auto-record preference. It stores sampled summaries and can export CSV to `Download/auriya/`. The recording is owned by the app and does not contain every raw frame event. The manager first tries a direct `LocalSocket`, then falls back to `su` running `auriyactl stats --stream --json`.

Sources: `src/core/stats/snapshot.rs`, `src/core/stats/fps.rs`, `src/daemon/context/telemetry.rs`, `src/daemon/ipc/handlers.rs`, and `android/app/src/main/kotlin/dev/auriya/app/data/stats/`.

### Recording storage and summary calculations

`BenchmarkRecorder` keeps a buffer of one `BenchmarkSample` per received snapshot with FPS. Each sample stores time offset, FPS/low/deviation/jank fields, CPU load, and available CPU/battery temperatures. An automatic start establishes the buffer; later samples fill it. Finalization skips saving an empty buffer, stops the foreground service, and writes `benchmark_sessions.json` under the app's files directory. It also attempts a CSV export to `Download/auriya/`.

`computeSessionStats` in `BenchmarkModels.kt` recalculates a session summary from sampled FPS values. Its operations differ from daemon frame percentiles:

1. Prefer samples above 15 FPS, falling back to all samples if none qualify.
2. Find a standard target with at least 55% of the active samples within 3 FPS.
3. For a dominant target above 60, try excluding values below 65% of that target if at least half the active samples remain.
4. With enough values, trim 5% from each end before taking a harmonic mean. Snap that mean to the dominant target when within 1.5 FPS.
5. Calculate low boundaries from the selected FPS samples with rounded indices, and deviation from `1000 / sampled_fps`.

The summary's `totalJank` is the maximum observed sample jank count, not the sum of all unique janky frames over the whole session. Its peak uses the maximum sampled average, possibly capped to the dominant target. The stored `low1Pct`/`low01Pct` on each sample are exported, but the session lows are recalculated from sampled average FPS. A session summary can therefore differ from the worst daemon low field.

The repository reparses stored samples and recomputes most summary fields when loading them. A later app version with different summary rules can change displayed summaries of an older recording. CSV is a snapshot of the exported session. Keep the file when you need to compare historical results with their original summary.

These recordings help compare repeatable workloads. They do not retain every frame, prove presentation accuracy, integrate electrical energy, or establish a complete count of missed display deadlines.
