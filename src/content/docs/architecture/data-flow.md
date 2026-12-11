---
title: "Data flow"
description: "Control requests, foreground events, configuration reloads, and telemetry sampling."
---

## Communication map

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Communication map, scroll horizontally to follow all connections">
  <img class="diagram-light" src="/diagrams/exchange-en-light.svg" width="1255" height="1843" alt="App and CLI text commands cross the Unix socket. TOML changes reach the watcher and engine. Android callbacks, actuator requests, Kala intervals, hardware reads, and JSON responses travel on distinct labeled connections." />
  <img class="diagram-dark" src="/diagrams/exchange-en-dark.svg" width="1255" height="1843" alt="App and CLI text commands cross the Unix socket. TOML changes reach the watcher and engine. Android callbacks, actuator requests, Kala intervals, hardware reads, and JSON responses travel on distinct labeled connections." />
  <figcaption>Arrow labels name the data crossing each boundary. <a href="/diagrams/exchange-en-light.svg">Open full diagram</a>. <a href="/diagrams/exchange-en.mmd">Mermaid source</a>.</figcaption>
</figure>

| Boundary | Data sent | Recipient and result |
| --- | --- | --- |
| Client to Unix socket | UTF-8 command tokens ending in newline | Per-client handler parses `Command` and calls its context method |
| Socket back to client | Greeting, text acknowledgement/error, JSON object/array, or stream markers | CLI formats the response; Kotlin parses the expected data lines |
| Android to observer | Binder callback Parcel containing PID, UID, and foreground/process fields | Stub emits `ProcessEvent`; engine resolves the package and ticks |
| Pipeline to actuator | `ActuatorCmd` | FIFO worker invokes the service adapter; full queue can drop the request |
| Pipeline to Kala worker | Attach/Detach PID plus oneshot reply sender | Worker owns probe resources and returns the attachment result |
| Kala to consumers | `Duration` through a broadcast channel | Separate FPS and FAS cursors; Auriya has removed the source PID at this boundary |
| TOML directory to daemon | File-change notification plus parsed settings/list | Watcher/engine updates supported live state and evaluates policy |
| Telemetry to manager | `ApiResponse<StatsSnapshot>` JSON line | Kotlin `Stats` feeds UI, HUD, and sampled recordings |

The socket request path calls shared context methods directly. Automatic session evaluation belongs to the engine's event loop. Sending `SET_PROFILE` does not enqueue a new engine pipeline tick or make the setting persistent by itself. The [IPC sequence](/internals/ipc-protocol/#request-dispatch-and-response) shows this distinction.

## Control requests

The manager and CLI connect to `/dev/socket/auriya.sock`. The server greets each connection with `OK AURIYA IPC`. Requests are newline-terminated text such as `STATUS` or `GET_STATS`. Replies depend on the command: plain text for status and acknowledgements, JSON for structured data.

<figure class="architecture-diagram sequence-diagram" tabindex="0" role="region" aria-label="Stats request sequence, scroll to read all participants">
  <img class="diagram-light" src="/diagrams/stats-en-light.svg" width="640" height="412" alt="The IPC handler greets the client. The client sends GET_STATS, the handler reads shared state and replies with a JSON snapshot, then QUIT is acknowledged with BYE." />
  <img class="diagram-dark" src="/diagrams/stats-en-dark.svg" width="640" height="412" alt="The IPC handler greets the client. The client sends GET_STATS, the handler reads shared state and replies with a JSON snapshot, then QUIT is acknowledged with BYE." />
  <figcaption>Single-request framing. <a href="/diagrams/stats-en-light.svg">Open full diagram</a>. <a href="/diagrams/stats-en.mmd">Mermaid source</a>.</figcaption>
</figure>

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

## End-to-end game entry

1. Android reports a foreground PID/UID through `IProcessObserver` or the observer fallback finds a changed package.
2. The engine resolves package identity and updates the status cache. Ingestion resolves candidate processes and power state; an explicit injection takes priority.
3. Policy checks screen state, foreground presence, battery saver, whitelist membership, prior package, and process validity in that order.
4. `EnterGame` applies the configured baseline and session state. Supported Android actions are queued to the actuator; probe attachment commands go to the separate eBPF worker.
5. Kala's kernel record travels through its ring/tracker to the shared duration broadcast. FAS and the FPS meter consume with separate cursors.
6. The daemon publishes session and hardware state. A stats client assembles JSON, and the manager/HUD/recorder consumes that representation.

Steps can overlap with collection jobs and incoming requests. A stats sample is not an acknowledgement that every queued game action completed. The [Binder page](/internals/binder-ipc/) and [Kala page](/internals/kala-research/) show the actual callback and probe code.

## Backpressure and scheduling

Binder callbacks use nonblocking sends so a slow engine cannot hold the callback thread indefinitely. That chooses bounded memory and possible event loss under pressure. Watch channels for display/thermal preserve latest state. Actuator FIFO preserves accepted command order. Broadcast preserves separate consumption positions until a subscriber falls behind its capacity.

Each mechanism has a different recovery signal: a dropped process event may be reconciled by a later tick, a lagged frame consumer logs loss, and a dropped actuator request has no per-command acknowledgement to the caller. A stream client reading slowly can stall its own writes while other client tasks and the engine have their own scheduling.

## File changes and consistency

The manager's file save and an IPC mutation take different paths. Manager edits serialize the modeled file through libsu, then request reload. IPC game mutations change shared daemon data and save through Rust's temporary-file rename. The directory watcher publishes a fresh list and forces identity re-evaluation.

These paths have no cross-process transaction covering UI state, file content, daemon memory, and hardware. If a file save fails, an optimistic UI value can differ from persisted state. If a device action fails after a valid save, the file can be correct while the requested behavior is absent. Diagnose the first boundary where the observed value diverges.
