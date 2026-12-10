---
title: "Data flow"
description: "Control requests, foreground events, configuration reloads, and telemetry sampling."
---

## Control requests

The manager and CLI connect to `/dev/socket/auriya.sock`. The server greets each connection with `OK AURIYA IPC`. Requests are newline-terminated text such as `STATUS` or `GET_STATS`. Replies depend on the command: plain text for status and acknowledgements, JSON for structured data.

```mermaid
sequenceDiagram
    accTitle: One stats request
    accDescr: A client receives the greeting, sends GET_STATS, reads the JSON envelope, and closes the connection with QUIT.
    participant C as Client
    participant I as IPC handler
    participant S as Shared state
    I->>C: OK AURIYA IPC
    C->>I: GET_STATS
    I->>S: Read published state and frame stats
    S-->>I: Snapshot inputs
    I-->>C: ApiResponse containing StatsSnapshot
    C->>I: QUIT
    I-->>C: BYE
```

`GET_STATS` builds a response using published CPU/GPU/thermal state, battery data, and FPS sources. `STREAM_STATS` creates its own telemetry collector and samples at the requested interval. The two paths have different sampling cadence; increasing client frequency does not speed up the daemon policy timer.

## Foreground events and policy

`ProcessObserver` receives Android foreground and process-death callbacks. `engine/loop.rs` resolves package/PID information, updates `SystemStatusCache`, and triggers a tick. Blocking package resolution is dispatched with `spawn_blocking`.

The pipeline reads power state and foreground identity, validates package processes, evaluates `PolicyEngine`, then applies its decision. Game entry can attach Kala probes, apply a profile, and queue supported Binder actions. PID exit, switching apps, and suspension lead to cleanup or a new policy decision.

Two event types have separate roles. Binder `ProcessEvent` travels on the observer channel. Internal `DaemonEvent` carries `PidExited`, `ForegroundChanged { pid, uid, foreground }`, or `ModuleUpdate`. It does not carry a resolved package string in that foreground variant.

## Telemetry publication

Each daemon tick invalidates its cached FPS sample. The first consumer reads `FpsMeter`; later consumers reuse the result. `publish_telemetry` writes current session fields, then starts one blocking hardware collection job if the screen is awake and no previous job is running. That job publishes CPU/GPU/thermal snapshots and can add process GPU memory.

`STREAM_STATS` uses a separate `TelemetryHub`, primes it before streaming, and skips missed timer ticks. Its loop samples hardware directly. This is distinct from the background worker used to publish daemon tick telemetry.

## Configuration and persistence

| Data | Path through the system |
| --- | --- |
| Global settings | App or file edit, `settings.toml`, config watcher, `Daemon::reload_settings` |
| Game profiles | App/file edit or supported IPC mutation, `gamelist.toml`, shared `Arc<GameList>`, whitelist rebuild |
| Blacklist | `blacklist.toml` and its configuration handling; see [blacklist reference](/reference/blacklist/) |
| Live stats | Runtime state and collectors, `StatsSnapshot`, JSON socket response |
| Recordings | App consumes stats and stores recording data in its own storage |

The repository templates live in `toml/`. Installation seeds `/data/adb/.config/auriya/` without overwriting existing files. Game-list saves write a temporary file and rename it. Logs and diagnostics also use disk, so socket transport should not be described as a system-wide absence of disk I/O.

Sources: `src/daemon/engine/loop.rs`, `src/daemon/engine/mod.rs`, `src/daemon/pipeline/`, `src/daemon/context/telemetry.rs`, and `src/daemon/ipc/handlers.rs`. See [the IPC protocol](/internals/ipc-protocol/) and [telemetry reference](/reference/stats-api/) for wire details.
