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

## Save and reload sequence

<figure class="architecture-diagram sequence-diagram" tabindex="0" role="region" aria-label="Configuration save sequence, scroll to read all participants">
  <img class="diagram-light" src="/diagrams/config-en-light.svg" width="1041" height="1454" alt="The manager writes modeled TOML through root shell and requests IPC reload. Separately, a directory watcher reads final-file changes and notifies the engine, which reloads settings or rebuilds game eligibility and evaluates policy." />
  <img class="diagram-dark" src="/diagrams/config-en-dark.svg" width="1041" height="1454" alt="The manager writes modeled TOML through root shell and requests IPC reload. Separately, a directory watcher reads final-file changes and notifies the engine, which reloads settings or rebuilds game eligibility and evaluates policy." />
  <figcaption>File persistence, IPC reload, and engine reload have distinct steps. <a href="/diagrams/config-en-light.svg">Open full diagram</a>. <a href="/diagrams/config-en.mmd">Mermaid source</a>.</figcaption>
</figure>

For an IPC `UPDATE_GAME`, the handler first mutates the shared list with `Arc::make_mut`, then tries `GameList::save`. A save error returns `ERR SAVE_GAMELIST` after the in-memory mutation; it does not roll that mutation back. Compare both `GET_GAMELIST` and the installed file when checking persistence. A successful save can independently cause a watcher notification and later policy evaluation.

## Invalid or unsupported values

Unknown Rust configuration keys are ignored. A malformed settings file logs an error and falls back to Rust defaults. Startup recovers a malformed game list as empty; failed watcher reloads keep the prior published list. Validate after manual edits so recovery does not hide a typo.

The Rust game parser supports FPS arrays, while the current Kotlin parser supports only a single target. App saves can drop an array value. See [game profiles](/reference/gamelist/) before mixing manual array edits with app saves.

Use [performance tuning](/getting-started/performance-tuning/) to choose values, [settings](/reference/settings/) for global keys, and [blacklist](/reference/blacklist/) for probe exclusions.

## Choosing an editing path

Use the manager for settings and single-target game profiles it can preserve. Use CLI game mutations when scripting the exposed fields. Use a root editor for fields or array forms outside the current manager/parser surface. These routes reach the same installed files but do not have identical validation or persistence behavior.

For a manual edit, copy the current files before changing them, keep required fields in any supplied section, save the final filename, then run `auriyactl config validate`. Inspect the saved content and daemon log. A successful process restart is not sufficient validation because settings and game-list startup recovery can hide malformed input.

The watcher observes the directory rather than only an old file inode. It ignores game-list temporary names containing `.tmp`, ending in `~`, or containing `.swp`, and reacts to supported final-file events. A failed watcher setup logs an error and leaves automatic file reload unavailable. An IPC reload and a full daemon restart remain distinct actions.

## Persistent settings and temporary controls

An app profile selection sends a runtime request and also writes the manager's modeled default mode to settings. A bare CLI profile request changes runtime state only. Logging level set by `set-log`, injection, and supported WALT commands similarly have their own lifetime; do not assume all controls are serialized into TOML.

After a change, verify the intended level: file content for persistence, daemon state for loaded configuration, and hardware/service readback for actual application. The [settings reference](/reference/settings/) identifies startup-only consumers and the [game-list reference](/reference/gamelist/) explains rewrite loss and save failures.
