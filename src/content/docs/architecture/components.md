---
title: "Components"
description: "Source locations and responsibilities for Auriya's runtime components."
---

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Component map">
  <img class="diagram-light" src="/diagrams/runtime-en-light.svg" width="424" height="637" alt="Manager and CLI use the shared socket context; Android and file events drive the daemon policy, FAS, and device adapters." />
  <img class="diagram-dark" src="/diagrams/runtime-en-dark.svg" width="424" height="637" alt="Manager and CLI use the shared socket context; Android and file events drive the daemon policy, FAS, and device adapters." />
  <figcaption>Runtime responsibilities. <a href="/diagrams/runtime-en-light.svg">Open full diagram</a>. <a href="/diagrams/runtime-en.mmd">Mermaid source</a>.</figcaption>
</figure>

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

### Manager state and writes

`UiViewModel.kt` exposes settings, games, daemon status, profile selection, recording state, and log/export state to Compose. File and process operations run on `Dispatchers.IO`. An update first changes UI state, then performs I/O and reconciles with daemon telemetry. A selected profile shown immediately by the UI can therefore precede the completed device action.

The profile button has two effects. It sends `SETPROFILE`, with a CLI fallback if no successful acknowledgement arrives, and serializes settings with both `daemon.defaultMode` and `fas.defaultMode` updated. A CLI-only `set-profile` request has no corresponding file write. Settings/game editors similarly serialize the model and call `RootShell.writeText`, then request CLI reload.

The actual settings-save body contains:

```kotlin
val content = TomlParser.serializeSettings(newSettings)
RootShell.writeText(ConfigPaths.SETTINGS_FILE, content)
RootShell.exec("${ConfigPaths.AURIYACTL_BIN} reload")
```

`RootShell` wraps libsu. `hasRoot()` may open a new shell and prompt; `hasCachedRoot()` only checks an existing shell. Its file writer uses a unique temporary path, then runs `mv` and `chmod 0644`. It catches thrown failures, but `run()` returns stdout without propagating the shell exit code, so the writer's boolean alone is not a verified persistence acknowledgement. Read the file back when diagnosing a failed save.

### Telemetry, HUD, and recordings

`StatsParser` prefers `LocalSocket` and falls back to a root CLI process when direct connection fails. It converts JSON lines into Kotlin models, while `BenchmarkRecorder` shares the newest stats as `StateFlow`. The [telemetry protocol](/reference/stats-api/) documents null/default handling and recorded summary formulas.

`OverlayService` owns the floating window and its lifecycle. Its stream interval is clamped to 200 through 5000 ms. It skips active sampling while no metrics are enabled, derives the displayed telemetry from each snapshot, and publishes a changed value to its UI flow. It can use additional procfs readings for selected missing CPU data. The HUD is an app feature and can stop independently of the daemon.

`BenchmarkRecordingService` keeps an ongoing foreground notification while a buffer is recording. Automatic recording follows the monitored package and the app's `AutoRecordPrefs`; `AppPrefs`, `OverlayPrefs`, theme preferences, and recording preferences are separate from daemon TOML. App removal can delete private recording/preference files while exported CSV files have their own storage lifecycle.

### Update check and installation

`data/update/OtaUpdateManager.kt` queries GitHub's latest-release API, then raw `update.json` if the API fails or cannot be parsed. It caches release metadata in memory for 15 minutes; automatic checks use a two-hour cooldown, and the update prompt can be snoozed for 24 hours. Reading installed module metadata uses root only when allowed; app version is a fallback.

Module installation downloads to an app-cache `.part` file, promotes it to the complete file, and compares SHA-256 when a usable checksum asset was fetched and parsed. Missing checksum asset, fetch failure, or an unparseable expected hash skips that comparison in the current code. This is optional verification, not a guaranteed signature check.

The app detects KernelSU, APatch, or Magisk's installer, stages the ZIP at `/data/local/tmp/auriya-ota.zip`, and launches installation detached. Detachment matters because the module installer can replace the app APK during its own operation. Status/log files report completion; success requests a reboot. APK-only installation instead opens Android's package installer through a FileProvider URI. Neither updating the UI APK alone nor downloading a ZIP changes the running daemon's code before its own update/restart.

### Discord presence and app diagnostics

`DiscordPresenceService` is an optional foreground service for game presence and an explicit preview. It constructs an activity from game label, mode, start time, and preferences, publishes it through `DiscordGatewaySession`, and resolves an asset when needed. A generation counter prevents an older asset lookup from updating a newer session. Exit uses a two-second grace period before clearing activity and disconnecting. Missing credentials/client ID, disabled preferences, network failure, or Android foreground-service restrictions can stop presence independently of game optimization.

`DiscordAuthManager`, gateway/protocol code, and asset resolution live in `android/app/src/main/kotlin/dev/auriya/app/discord/`. They use network access for Discord integration; ordinary local daemon IPC does not require that integration. Do not export authentication material as debugging output.

`UiWatchdog`, `ExitInfoCollector`, `UiDropboxStore`, and `LogExporter` collect app stalls, Android exit records, and diagnostic exports. They are independent of the native daemon watchdog. See [debugging](/development/debugging/) for thresholds, archive contents, and limits.
