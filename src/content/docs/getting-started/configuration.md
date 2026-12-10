---
title: "Configuration"
description: "Choose where to edit settings and understand how changes reach the daemon."
---

## Configuration files

The manager app provides controls for global settings and game profiles. Root users can also edit the installed TOML files directly.

| File under `/data/adb/.config/auriya/` | Purpose |
| --- | --- |
| `settings.toml` | Global daemon, frame scheduling, WALT, thermal, and rotation settings |
| `gamelist.toml` | Exact package names and per-game settings |
| `blacklist.toml` | Custom exclusions from frame-probe attachment |

Templates live in `toml/` in the source repository. Existing installed files survive module updates, so an update does not automatically replace old values with new template defaults.

## How edits reach the daemon

The configuration watcher observes Modify/Create events in the directory, including supported rename-based saves. A settings change triggers the engine reload and a tick. Game-list changes publish a new shared list, rebuild the whitelist, and trigger evaluation. The game-list loader tries up to three times with two-second gaps if parsing fails.

The manager writes TOML; the CLI can mutate supported game fields using `add-game`, `update-game`, and `remove-game`. `auriyactl config show`, `config path`, and `config validate` inspect configuration. There is no CLI command to set an arbitrary global key.

`auriyactl reload` reloads the game list, balance governor, and WALT state through IPC. It does not perform every operation of the engine settings watcher. See [reload behavior](/reference/settings/#reload-behavior) for controller recreation and startup-only state.

## Invalid or unsupported values

Unknown Rust configuration keys are ignored. A malformed settings file logs an error and falls back to Rust defaults. A malformed game-list file fails startup; failed runtime reloads keep the prior list. Validate after manual edits so recovery does not hide a typo.

The Rust game parser supports FPS arrays, while the current Kotlin parser supports only a single target. App saves can drop an array value. See [game profiles](/reference/gamelist/) before mixing manual array edits with app saves.

Use [performance tuning](/getting-started/performance-tuning/) to choose values, [settings](/reference/settings/) for global keys, and [blacklist](/reference/blacklist/) for probe exclusions.
