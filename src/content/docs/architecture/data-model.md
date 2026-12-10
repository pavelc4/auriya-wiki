---
title: "Data model"
description: "Persisted configuration, shared runtime state, events, and telemetry payloads."
---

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
