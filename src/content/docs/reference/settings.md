---
title: "settings.toml reference"
description: "Shipped global settings, their consumers, and reload limits."
---

The daemon loads `/data/adb/.config/auriya/settings.toml`. The repository template is `toml/settings.toml`; `module/customize.sh` installs it only if the destination is absent. The daemon uses this path internally, without a `--settings` flag.

## Shipped defaults

```toml
[daemon]
log_level = "info"
check_interval_ms = 2000
default_mode = "balance"

[cpu]
default_governor = "schedutil"

[dnd]
default_enable = true

[window]
auto_rotation = false

[fas]
enabled = true
default_mode = "balance"
thermal_threshold = 90.0
poll_interval_ms = 100
target_fps = 60

[dynamic_governor]
enabled = true
cv_threshold = 0.22
debounce_frames = 3

[walt]
enabled = true
auto_tune = true

[ceiling]
default = "balance"

[thermal]
enabled = true

[modes.powersave]
margin = 5.0
thermal_threshold = 80.0

[modes.balance]
margin = 2.0
thermal_threshold = 90.0

[modes.performance]
margin = 1.0
thermal_threshold = 95.0

[modes.fast]
margin = 0.0
thermal_threshold = 95.0
```

## Global controls

Values below are the shipped values, not a promise that every missing or malformed field takes the same fallback.

| Key | Shipped value | Runtime use |
| --- | --- | --- |
| `daemon.log_level` | `"info"` | Startup tracing filter; use `auriyactl set-log debug` for a live change |
| `daemon.check_interval_ms` | `2000` | Normal timer delay, clamped to at least 100 ms; game ticks use 500 ms and suspended ticks 2000 ms |
| `daemon.default_mode` | `"balance"` | Configured fallback mode; runtime profile selection also uses shared `active_mode` |
| `cpu.default_governor` | `"schedutil"` | Governor used for balance; use a governor available on the device |
| `dnd.default_enable` | `true` | Gates game DnD together with per-game `enable_dnd`; also captured as the IPC add-game default at startup |
| `window.auto_rotation` | `false` | Portrait lock when false; thaw rotation when true, unless a game requests `freeze_rotation` |
| `walt.enabled` | `true` | Enables supported WALT tuning |
| `walt.auto_tune` | `true` | Enables automatic WALT tuning |
| `ceiling.default` | `"balance"` | Default CPU ceiling level |
| `ceiling.low_freq_little_khz` | Omitted | Optional little-cluster Low ceiling in kHz |
| `ceiling.low_freq_big_khz` | Omitted | Optional big-cluster Low ceiling in kHz |
| `thermal.enabled` | `true` | Allows supported per-game `sconfig` presets |
| `thermal.default` | Omitted | Optional raw `sconfig` restore value; otherwise uses the captured ROM value |

## Frame scheduling controls

| Key | Shipped value | Runtime use |
| --- | --- | --- |
| `fas.enabled` | `true` | Allows FAS when a controller exists |
| `fas.default_mode` | `"balance"` | Initial `FasTuning::from_settings` selection; in-session tuning uses `FasTuning::for_mode` with the active profile |
| `fas.thermal_threshold` | `90.0` | Thermal threshold fallback when a tuning mode has no matching table |
| `fas.poll_interval_ms` | `100` | Kala stream polling parameter; the stream clamps it to 1 through 500 ms |
| `fas.target_fps` | `60` | Parsed configuration value; the current daemon initializes targets from display rates and chooses session targets in `pipeline/fas.rs` |
| `dynamic_governor.enabled` | `true` | Enables bottleneck classification; disabling it uses balanced boosts |
| `dynamic_governor.cv_threshold` | `0.22` | Coefficient-of-variation threshold for classification |
| `dynamic_governor.debounce_frames` | `3` | Persistence needed before accepting a new bottleneck class |
| `modes.<name>.margin` | See template | FPS margin subtracted from the selected target |
| `modes.<name>.thermal_threshold` | See template | Per-mode FAS thermal threshold |

When a game has no `target_fps`, the current FAS pipeline derives candidates from supported display rates, filters them by the applied refresh-rate limit, and falls back to 60 if the list is empty. A detected floating window uses a 30 FPS FAS target. These values control the scheduler; they do not guarantee the game will render at that rate.

## Reload behavior

The directory watcher invokes `Daemon::reload_settings` in `src/daemon/engine/mod.rs` and triggers a tick. It updates the balance governor, configured mode, normal interval, WALT settings, ceiling configuration, and shared settings. Existing FAS controllers receive tuning via `set_tuning` when their lock is available; session processing also refreshes tuning after the reload.

Changing `fas.enabled` does not construct a missing controller. Restart after enabling FAS if it was disabled at startup, or after changing `fas.poll_interval_ms`, which belongs to the existing eBPF stream. A file reload does not reload the tracing filter. The IPC add-game DnD default remains the value captured at startup. Rotation and thermal consumers read shared settings when their application paths run; a reload does not recreate the whole daemon.

`auriyactl reload` sends IPC `RELOAD`. Its handler reloads the game list and refreshes the balance governor and WALT state. It is narrower than the settings watcher's engine reload.

## Parsing and Android parity

`Settings::load` creates a missing file from Rust defaults when possible. All top-level sections have serde defaults. Fields inside a supplied section can still be required. A parse error logs the failure and returns `Settings::default()`, so a daemon that starts successfully may be using recovered settings. Use `auriyactl config validate` to catch malformed input.

Unknown keys are ignored. The Kotlin models and parser live in `android/app/src/main/kotlin/dev/auriya/shared/`. The current Kotlin `FasConfig` constructor still defaults polling to 300 ms, while the parser's initial value, Rust default, and shipped file use 100 ms. Its invalid-value fallback also differs for polling and CV. Preserve explicit valid values and do not assume every constructor or recovery path matches the template.

Sources: `src/core/config/settings.rs`, `src/core/fas/tuning.rs`, `src/daemon/pipeline/fas.rs`, `src/daemon/context/gamelist.rs`, and `android/app/src/main/kotlin/dev/auriya/shared/config/TomlParser.kt`.

## How settings become decisions

`daemon.default_mode` and the shared runtime active mode provide default-profile state. Game entry can select a per-game mode, and continuing FAS resolves its margin/thermal limit from that active profile. `fas.default_mode` therefore does not permanently override every game's tuning. `fas.target_fps` is parsed but does not replace the current pipeline's per-game/display-derived target selection.

Margin is subtracted: `adjusted_target = max(target + offset - margin, 1)`. Raising it relaxes the proportional target for a fixed interval. `cv_threshold` separates low-variance slow intervals into the GPU heuristic and higher-variance ones into CPU. `debounce_frames` advances per classification call rather than every raw event received. Read the [full controller calculation](/internals/profile-scheduler/) before changing these values.

The temperature thresholds belong to the controller's chosen thermal source. They are not battery-temperature targets, evidence that all sensor types measure the same place, or permission to bypass the ROM's protection. `thermal.enabled` gates vendor preset application; it is separate from the FAS temperature comparison.

## Reload checklist by consumer

| Change | Verification |
| --- | --- |
| Governor/default mode/timer | Inspect loaded state/log after the watcher tick; game state can choose another profile |
| Margin/CV/thermal tuning | Inspect FAS evaluation after a live reload and active-mode resolution |
| Poll interval | Restart to recreate the stream, then check the logged interval |
| Enable FAS after disabled startup | Restart to construct the missing controller |
| Log filter | Use `set-log` or restart; file reload alone does not reload tracing |
| DnD default for newly added IPC games | Restart to change the startup-captured add-game default |

There is no schema-level rejection of every unknown mode, out-of-range semantic value, or misspelled key. `config validate` checks the implemented parser, and runtime logs identify fallback behavior. Preserve complete sections when hand-editing because serde defaults on a missing section differ from required fields inside a present section.
