---
title: "Data model"
description: "Persisted configuration, shared runtime state, events, and telemetry payloads."
---

## Serialization and ownership map

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Data ownership map, scroll to follow all boundaries">
  <img class="diagram-light" src="/diagrams/model-en-light.svg" width="898" height="1751" alt="Kotlin configuration models share TOML with Rust settings and game lists. Events feed the daemon, which publishes shared state. Frame statistics and hardware readings join a StatsSnapshot, cross the socket as JSON, and reach UI or app-owned recordings." />
  <img class="diagram-dark" src="/diagrams/model-en-dark.svg" width="898" height="1751" alt="Kotlin configuration models share TOML with Rust settings and game lists. Events feed the daemon, which publishes shared state. Frame statistics and hardware readings join a StatsSnapshot, cross the socket as JSON, and reach UI or app-owned recordings." />
  <figcaption>TOML configuration, runtime state, wire JSON, and app storage have different lifetimes. <a href="/diagrams/model-en-light.svg">Open full diagram</a>. <a href="/diagrams/model-en.mmd">Mermaid source</a>.</figcaption>
</figure>

## Persisted configuration

Daemon configuration lives in TOML files under `/data/adb/.config/auriya/`. Repository templates live in `toml/`. The app also has its own preferences and recording storage.

| Entity | Rust definition | Purpose |
| --- | --- | --- |
| `Settings` | `src/core/config/settings.rs` | Global daemon, FAS, WALT, ceiling, thermal, and rotation settings |
| `GameList` and `GameProfile` | `src/core/config/gamelist.rs` | Per-package profile and game features |
| Blacklist configuration | `src/core/config/blacklist.rs` | Packages excluded by blacklist handling |

`Settings` contains `daemon`, `cpu`, `dnd`, `fas`, `dynamic_governor`, `ceiling`, `thermal`, `window`, `walt`, and `modes`. Missing sections have serde defaults. A malformed settings file is logged and recovered with `Settings::default()`; missing fields inside a supplied section can still cause that recovery.

`GameProfile` requires `package`, `cpu_governor`, and `enable_dnd`. Optional values include `target_fps` (one integer or an array), `refresh_rate`, `mode`, and `thermal_preset`. Boolean switches are `wifi_lock`, `statusbar_lock`, `touch_boost`, `power_hal`, `silence_vibrator`, and `freeze_rotation`. The schema has no per-game `ceiling` field.

Rust configuration types, the templates, and Kotlin models plus `TomlParser.kt` must agree. Unknown Rust fields are not rejected. App parsing and rewriting can also lose fields it does not know. See [settings](/reference/settings/) and [game profiles](/reference/gamelist/) before adding a key.

## Runtime state

| Type | Location | Role |
| --- | --- | --- |
| `Daemon` | `src/daemon/engine/mod.rs` | Owns the engine, last applied state, controllers, and workers |
| `DaemonContext` | `src/daemon/context/mod.rs` | Shared IPC handles, profile lock, game-list reference, and runtime controls |
| `CurrentState` | `src/daemon/model/state.rs` | Published package/PID, power flags, profile, FPS source, and hardware snapshots |
| `LastState` | `src/daemon/model/state.rs` | Previously applied package, PID, profile, and thermal state |
| `PipelineInput` | `src/daemon/pipeline/mod.rs` | Power, foreground package, process candidates, PID validity, and floating-window state |

The game list is shared as `Arc<RwLock<Arc<GameList>>>`. A tick takes an `Arc` snapshot; mutations can publish a new list while readers retain the old snapshot.

## Events

Binder observer events and daemon events use separate channels. `DaemonEvent`, defined in `src/daemon/model/event.rs`, has these variants:

| Variant | Payload | Meaning |
| --- | --- | --- |
| `PidExited` | `i32` PID | The tracked process exited |
| `ForegroundChanged` | `pid: i32`, `uid: i32`, `foreground: bool` | A foreground transition needs evaluation |
| `ModuleUpdate` | No payload | Stop gracefully for a staged module update |

The internal event channel holds 16 messages. The Binder observer channel created in `engine/loop.rs` holds 32. `ActuatorCmd` uses a separate 64-command queue for ordered actions.

## Telemetry payloads

`StatsSnapshot` in `src/core/stats/snapshot.rs` contains `fps`, `thermal`, `battery`, `cpu`, `gpu`, `session`, `daemon`, `binder`, `system`, and optional `walt`. Stats requests wrap it in `ApiResponse<StatsSnapshot>`. Other IPC commands can return plain text.

`session.active` means a foreground package is being monitored. `session.is_game` identifies a whitelisted game session. Recording and game-presence logic must distinguish them. `fps` can be absent, or it can contain a fallback reading with one sample and no measured frame distribution. See [the telemetry reference](/reference/stats-api/).

## Schema ownership across Rust and Kotlin

There are two serialization boundaries. TOML joins the daemon's Rust configuration to the manager's Kotlin models. JSON joins runtime Rust snapshots to `StatsModels.kt`. A field can parse correctly on one boundary and be absent on the other; adding a UI control alone cannot make a daemon consume its value.

The current exception is FPS arrays: Rust uses `TargetFpsConfig::Single(u32)` or `Array(Vec<u32>)`, while Kotlin's game target is a nullable integer. A manager rewrite can discard an array. Global FAS constructor defaults also differ between Kotlin and the shipped template. These are current compatibility limits, documented in [settings](/reference/settings/) and [game profiles](/reference/gamelist/).

Configuration sanitization removes an initial UTF-8 BOM and stray NUL bytes before TOML parsing. `GameList::load` reports a parse error, while startup's `load_all_from` catches that error and uses an empty game list. Runtime watcher reload instead keeps the previous published snapshot on failure. The same malformed file can therefore have different startup and reload consequences.

## Snapshots, locks, and notifications

The shared game list is an outer lock around an `Arc<GameList>`. Readers clone the inner Arc while holding the read lock briefly. A writer can build/publish a replacement while an existing reader continues using its prior immutable snapshot. This avoids holding a read lock throughout device work, but a just-published list is not retroactively substituted into an already running tick.

| State/channel | Ownership and loss behavior |
| --- | --- |
| Process/internal mpsc | Queued events, with `try_send` at several producers; full queues can lose notifications |
| Actuator mpsc | FIFO for accepted actions; full/closed queue drops new commands |
| Display/thermal watch | Latest state and change notification; intermediate updates can be coalesced |
| Kala broadcast | Independent consumer cursors; slow consumers can lag and lose older durations |
| CurrentState lock | Shared published values, not a simultaneous acquisition of every sensor |

`LastState` and adapter caches often describe what was requested/applied through a helper rather than a fresh readback. A matching cached profile can suppress a repeat write even when another process later changed a node. The vendor-clobber diagnostic helps identify some of those cases.

## App-owned persistent entities

`BenchmarkSample` contains a telemetry sample's time offset, rate statistics, CPU load, and nullable temperatures. `BenchmarkSession` adds package/label/profile, start/end times, sample count, summary values, and the sample list. `BenchmarkRepository` serializes sessions to the app's `benchmark_sessions.json`; loading may recompute summaries from samples.

`AppPrefs`, theme settings, overlay layout/metrics, auto-record flags, update metadata cache, and Discord preferences belong to app storage. They do not automatically become `Settings` or `GameProfile` fields. Removing the root module's config directory and uninstalling the app affect different data owners. See [filesystem locations](/reference/filesystem/) before backing up or deleting state.
