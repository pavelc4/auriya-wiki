---
title: "Architecture overview"
description: "How Auriya's daemon, manager app, and CLI share work and state."
---

Auriya 2.2.2 runs a Rust daemon as root on Android 13 or newer. The Compose manager app and `auriyactl` are clients of that daemon. The module starts it at boot, so automatic profiles keep working when the app is closed.

```mermaid
flowchart TD
    accTitle: Auriya runtime components
    accDescr: The manager and CLI send text commands to a Unix socket. The daemon evaluates policy, queues Binder actions, and collects telemetry in a blocking worker.
    app["Compose manager"] <--> ipc["Unix socket and IPC handlers"]
    cli["auriyactl"] <--> ipc
    ipc <--> state["DaemonContext and CurrentState"]
    events["Process, display, thermal, and file events"] --> engine["Daemon event loop"]
    engine --> policy["Ingest, decide, apply"]
    policy --> fas["FAS and profile actions"]
    policy --> actuator["FIFO actuator thread"]
    actuator --> binder["Android Binder services"]
    fas --> kernel["Kernel interfaces"]
    engine --> collector["Blocking telemetry worker"]
    collector --> state
    kernel --> collector
```

## Runtime responsibilities

| Component | Owns | Source |
| --- | --- | --- |
| Daemon | Foreground tracking, policy, game sessions, hardware changes, and IPC | `src/daemon/` |
| Manager app | Configuration screens, HUD, session recordings, and app preferences | `android/app/` |
| Shared Kotlin package | Configuration models and TOML parsing inside the app module | `android/app/src/main/kotlin/dev/auriya/shared/` |
| CLI | Terminal commands, monitoring, and diagnostics | `src/cli/` |
| Root module | Installation, boot startup, and removal | `module/` |

`src/core/` contains configuration, policy, frame processing, telemetry, and profile logic. `src/platform/` contains Binder, CPU/GPU, thermal, and vendor adapters. Some current core modules call platform helpers, including profile application and stats assembly. These directories describe responsibilities; the implementation does not enforce a pure domain boundary throughout.

## Event loop and blocking work

`src/main.rs` uses `#[tokio::main]`, which selects Tokio's multithread runtime. `src/daemon/engine/loop.rs` runs the main `tokio::select!` loop. Each tick calls `ingest`, `decide`, and `apply`; the apply stage invokes FAS when policy requests it.

The event loop also wakes for Binder callbacks, PID exit, display and thermal events, configuration changes, module updates, and termination signals.

| State | Timer delay |
| --- | --- |
| Active game | 500 ms |
| Normal foreground use | `daemon.check_interval_ms`, shipped as 2000 ms and clamped to at least 100 ms |
| Screen off or battery saver | 2000 ms |

These are timer delays between iterations, not guaranteed sample periods. Events can trigger earlier ticks, and processing takes time.

`publish_telemetry` updates session state, then schedules CPU/GPU/thermal collection with `spawn_blocking`. An atomic flag allows one collection job at a time. Screen-off ticks skip that collection. FPS is sampled at most once per daemon tick and reused by its consumers. Game-list readers share an `Arc<GameList>` snapshot instead of cloning every entry on each tick.

`src/daemon/pipeline/actuator.rs` queues Binder actions on a dedicated thread. It processes accepted commands in FIFO order. The queue holds 64 commands; a full or closed queue logs a warning and drops the new command. Enqueuing an action does not confirm that Android applied it.

## Profiles and frame control

The available modes are `powersave`, `balance`, `performance`, and `fast`. Screen-off always selects powersave. Battery saver selects powersave for an unlisted foreground app; whitelisted games follow the game policy. Returning from screen-off forces the active game through entry again so its game state can be restored.

FAS needs a working Kala eBPF stream. The FPS meter can fall back to a SurfaceFlinger listener and then sysfs, so an FPS reading alone does not establish that FAS is running. Hardware support and vendor behavior determine which actions take effect.

See [data flow](/architecture/data-flow/) for transport and sampling details, [components](/architecture/components/) for source locations, and [profile scheduling](/internals/profile-scheduler/) for policy decisions.
