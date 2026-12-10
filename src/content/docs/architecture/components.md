---
title: "Components"
description: "Source locations and responsibilities for Auriya's runtime components."
---

## Daemon orchestration

The `auriya` binary starts in `src/main.rs`. It installs diagnostics and logging, checks root access, takes an instance lock, loads configuration, and starts Binder plus the daemon engine.

| Directory | Responsibility |
| --- | --- |
| `src/daemon/engine/` | Daemon construction, event loop, settings reload, tick state, and background telemetry publication |
| `src/daemon/pipeline/` | `ingest`, `decide`, `apply`, FAS execution, and the ordered actuator worker |
| `src/daemon/context/` | Shared IPC context and handlers for profiles, game-list changes, and telemetry |
| `src/daemon/model/` | `CurrentState`, `LastState`, `DaemonEvent`, and startup configuration |
| `src/daemon/ipc/` | Text-command parser, Unix socket listener, responses, and stats streams |
| `src/daemon/watcher/` | Configuration and staged-module-update watchers |
| `src/daemon/diag/` | Startup guards, signal handling, daemon watchdog, and diagnostic events |

The event loop owns `Daemon`. IPC handlers share a `DaemonContext` containing locks and references to selected state. `CurrentState` holds the published package, PID, profile, FPS, and hardware snapshots. These are separate types with different lifetimes and responsibilities.

## Core processing

| Directory | Responsibility |
| --- | --- |
| `src/core/config/` | Settings, game-list, and blacklist schemas plus installed paths |
| `src/core/policy/` | Policy evaluation from a system snapshot |
| `src/core/fas/` | Frame history, target selection, bottleneck classification, and scaling decisions |
| `src/core/ebpf/` | Kala frame-stream integration |
| `src/core/fps/` | FPS source selection: eBPF, SurfaceFlinger, then sysfs |
| `src/core/profile/` | Mode parsing and profile application |
| `src/core/scaling/` | Scaling actions, platform capabilities, and WALT data |
| `src/core/telemetry/` | CPU, GPU, and battery collection |
| `src/core/stats/` | `FpsStats`, `StatsSnapshot`, and `ApiResponse<T>` |
| `src/core/status/` | System status cache and file-watcher support |
| `src/core/pid/` | PID lifetime tracking |
| `src/core/logger/` | Log writing, diagnostic context, telemetry logs, and DropBox reports |

Core includes platform integration in the current implementation. Use [the architecture overview](/architecture/overview/) when assessing module boundaries.

## Platform adapters

`src/platform/binder/` connects to Android services through `rsbinder`. Its process observer receives foreground events; its actuators handle display, power, Wi-Fi, DnD, rotation, and other supported system actions. Binder availability and transaction support depend on the Android build.

`src/platform/cpu/` owns topology, governors, and ceilings. `src/platform/gpu/` handles supported GPU paths. `src/platform/thermal/` reads thermal zones and vendor `sconfig`. `src/platform/vendor/` contains SoC detection, vendor locks, and WALT/Snapdragon/MediaTek tuning. `src/platform/common/` contains procfs access, device information, and shared system tweaks.

## Android manager and CLI

`android/app/` is the Compose app (`dev.auriya.app`, with `.debug` added for debug builds). It owns the screens, floating HUD, recordings, and app preferences. The shared Kotlin models and TOML parser live under `android/app/src/main/kotlin/dev/auriya/shared/`. Root-shell support lives in `android/app/src/main/kotlin/dev/auriya/app/data/RootShell.kt`. Gradle includes only the `:app` module.

`src/bin/auriyactl.rs` enters the CLI. `src/cli/app/` declares commands, `executor.rs` dispatches them, `commands/` implements them, and `output/` formats results. Some commands use the daemon socket; others inspect files or call Binder directly. See [the command reference](/reference/commands/).
