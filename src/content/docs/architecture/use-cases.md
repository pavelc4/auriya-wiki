---
title: "Use cases"
description: "User actions and the app, daemon, and storage paths that carry them out."
---

## Install and start

Flash the module ZIP through the root manager, then reboot. The installer deploys binaries and configuration; `service.sh` starts the daemon after Android boot. Open the manager and grant root access. See [installation](/getting-started/installation/) and [module lifecycle](/architecture/module-lifecycle/).

## Change a profile

The manager or `auriyactl set-profile performance` sends `SET_PROFILE PERFORMANCE`. The daemon takes the profile lock and applies the requested profile. The acknowledgement is plain text. Game policy and power state still affect subsequent decisions; a runtime request does not rewrite global configuration.

## Add or edit a game

The manager writes game configuration, and CLI commands can mutate the supported fields through IPC. `ADD_GAME`, `REMOVE_GAME`, and `UPDATE_GAME` update the shared list and save `gamelist.toml` with a temporary-file rename. The directory watcher then refreshes eligibility. See [game profiles](/reference/gamelist/) for the fields and the smaller set accepted by IPC updates.

## Adjust global settings

Change settings in the manager or edit `settings.toml` with root access. The watcher triggers `Daemon::reload_settings` and a tick. Existing FAS controllers can receive updated tuning; changing the eBPF polling interval requires a restart to recreate its stream. See [reload behavior](/reference/settings/#reload-behavior).

## Play a configured game

Binder events identify foreground changes. The daemon validates process information and evaluates policy. A whitelisted game with a PID can enter a session, apply its profile, attach supported frame probes, and queue the enabled game actions. Leaving the game or turning the screen off releases game state. Waking the screen retriggers entry for the foreground game.

## Read live telemetry

The manager's `StatsParser.streamStats` first tries an Android `LocalSocket`. If that fails, it starts `auriyactl stats --stream --json` through `su`. It consumes JSON lines and sends `STOP` when closing the direct stream. The [telemetry reference](/reference/stats-api/) explains null values and source limitations.

## Record a session

`BenchmarkRecorder` runs in the app. It streams stats when the UI, a recording, or auto-record preferences require them. Auto-record checks `session.active`, the package, and that package's preference. It finalizes an automatic recording when the monitored session becomes inactive or the package changes, and keeps a foreground recording service while recording. Session data is stored by the app; CSV export uses `Download/auriya/`.

These recordings contain sampled stats, not every frame event from the daemon. The daemon's `session.is_game` flag identifies game sessions separately from `session.active`.
