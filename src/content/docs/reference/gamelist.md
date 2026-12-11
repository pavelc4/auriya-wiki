---
title: "gamelist.toml reference"
description: "Per-game fields, defaults, FPS targets, and supported IPC mutations."
---

`/data/adb/.config/auriya/gamelist.toml` lists packages that receive game-session policy. Templates live in `toml/gamelist.toml`. Each `[[game]]` table describes one exact package name.

## Fields

| Key | Type | Omitted value or requirement |
| --- | --- | --- |
| `package` | String | Required; exact package name |
| `cpu_governor` | String | Required; an empty string falls back to the global balance governor |
| `enable_dnd` | Boolean | Required; effective game DnD also requires global `dnd.default_enable` |
| `target_fps` | Integer or integer array | Optional; session targets are derived from supported display rates when absent |
| `refresh_rate` | Integer, Hz | Optional display override |
| `mode` | String | Optional; defaults to Performance, including unknown values |
| `thermal_preset` | String | Optional vendor `sconfig` preset; requires global thermal control and device support |
| `wifi_lock` | Boolean | `true` |
| `statusbar_lock` | Boolean | `true` |
| `touch_boost` | Boolean | `true` |
| `power_hal` | Boolean | `true` |
| `silence_vibrator` | Boolean | `false` |
| `freeze_rotation` | Boolean | `false` |

The schema has no per-game `ceiling` key. Configure ceilings globally in [settings](/reference/settings/). Game modes accept `powersave`, `balance`, `performance`, and `fast`; the apply path also accepts numeric aliases and `fas` for Fast.

When `freeze_rotation` is true, Auriya requests a lock at the current orientation. Otherwise global `window.auto_rotation` chooses portrait lock or automatic rotation. Requests execute through the actuator queue and depend on ROM support.

## FPS targets

Rust accepts either `target_fps = 60` or `target_fps = [60, 90, 120]`. These are example forms, not the shipped game list or measured device capabilities. An array supplies candidate targets. A floating window detected by the daemon overrides the FAS target to 30.

The current Kotlin `GameProfile` uses a nullable integer for `targetFps`. Its TOML parser reads only an integer. A file containing an FPS array can lose that value if the app reads and rewrites the whole list. Use a single target when managing that file through the app, or preserve and review array-based configuration after app saves.

## How entries are added and changed

`auriyactl add-game <package>` sends `ADD_GAME`. It creates governor `performance`, mode `performance`, DnD from the startup default, the four enabled switches above, and the two disabled switches. FPS, refresh rate, and thermal preset start unset. Duplicate adds return an error.

`auriyactl update-game <package>` supports `--mode`, `--fps`, `--fps-array`, `--refresh-rate`, `--governor`, and `--dnd`. The wire parser accepts these tokens:

| Token | Field |
| --- | --- |
| `gov=<name>` | `cpu_governor` |
| `dnd=<true\|false>` | `enable_dnd` |
| `fps=<number>` | Single `target_fps` |
| `fps_array=<comma-separated-values>` | Array `target_fps`, takes precedence over `fps` |
| `rate=<Hz>` | `refresh_rate` |
| `mode=<name>` | `mode` |

Unknown update tokens and values that fail optional parsing are ignored. The Rust update type has more fields than this wire parser exposes. Edit the TOML through the manager or a root editor for those other fields.

## Persistence

`GameList::save` serializes the list into `gamelist.toml.tmp`, then renames it over the destination. Saving replaces comments and unknown fields. An error saving after an in-memory mutation can leave memory and disk different until a later reload or save.

A missing game-list file loads as empty. `GameList::load` returns an error for a malformed file, but the startup `load_all_from` wrapper logs that error and recovers with an empty list. Failed watcher reloads retain the previously published list, trying up to three times with two-second gaps. Hand-written duplicate packages parse, the first match supplies the profile, and removal deletes all matching entries.

Sources: `src/core/config/gamelist.rs`, `src/daemon/context/gamelist.rs`, `src/daemon/ipc/commands.rs`, `src/daemon/pipeline/apply.rs`, and `android/app/src/main/kotlin/dev/auriya/shared/config/TomlParser.kt`.

## Complete single-game example

This example names an illustrative package and uses only schema fields. Choose a governor and refresh rate supported by the actual device before applying it:

```toml
[[game]]
package = "com.example.game"
cpu_governor = "schedutil"
enable_dnd = true
target_fps = 60
refresh_rate = 60
mode = "performance"
wifi_lock = true
statusbar_lock = false
touch_boost = true
power_hal = true
silence_vibrator = false
freeze_rotation = false
```

`thermal_preset` is intentionally omitted because its support and value mapping depend on the ROM. Omission leaves the game without that explicit preset. Target FPS affects controller calculations; refresh rate requests a display mode. The game still needs its own render cap/settings and sufficient hardware headroom.

## Following a field into application

| Field group | Consumer and effect |
| --- | --- |
| Package and mode | Whitelist lookup, policy decision, game entry, baseline profile |
| Governor and target | Profile CPU helper and FAS controller |
| Refresh rate | Supported mode selection, queued display override, restore on exit |
| DnD | Global and per-game switches combined before the notification request |
| Wi-Fi/status bar/touch/power | Session actuator commands when enabled and supported |
| Vibration/rotation | Optional silence and orientation requests |
| Thermal preset | Vendor `sconfig` application under global thermal control |

File persistence and hardware application are separate. A save can succeed while a later actuator fails. Conversely, a failed disk save after an in-memory IPC mutation can leave the running daemon using an update that will disappear after reload. Inspect both `list-games`/the file and relevant device readbacks.

## Integer and rewrite limits

Rust's custom scalar FPS deserializer casts an `i64` or `u64` to `u32`; it does not reject every out-of-range scalar before narrowing. Arrays deserialize as `u32` elements. Use positive, realistic targets instead of treating successful TOML parsing as complete semantic validation. Empty arrays and zero targets are not useful supported tuning choices.

App editing rewrites the entire modeled list. Unknown fields, comments, and unsupported FPS array values can be lost even when changing a different game. Keep a copy before mixing manual extensions with manager saves. Runtime target-array sorting/deduplication does not change the serialized file by itself.
