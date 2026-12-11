---
title: "Use cases"
description: "User actions and the app, daemon, and storage paths that carry them out."
---

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="User actions and execution paths">
  <img class="diagram-light" src="/diagrams/usecases-en-light.svg" width="755" height="1043" alt="Installation reaches service.sh and the daemon. Runtime commands use the socket, persisted settings use TOML and the watcher, and JSON stats return to the UI, HUD, and recorder." />
  <img class="diagram-dark" src="/diagrams/usecases-en-dark.svg" width="755" height="1043" alt="Installation reaches service.sh and the daemon. Runtime commands use the socket, persisted settings use TOML and the watcher, and JSON stats return to the UI, HUD, and recorder." />
  <figcaption>Actions and the processes that own them. <a href="/diagrams/usecases-en-light.svg">Open full diagram</a>. <a href="/diagrams/usecases-en.mmd">Mermaid source</a>.</figcaption>
</figure>

## Install and start

Flash the module ZIP through the root manager, then reboot. The installer deploys binaries and configuration; `service.sh` starts the daemon after Android boot. Open the manager and grant root access. See [installation](/getting-started/installation/) and [module lifecycle](/architecture/module-lifecycle/).

## Change a profile

The manager or `auriyactl set-profile performance` sends a profile command. The daemon takes the profile lock and applies it, returning plain text. The manager additionally persists its default mode in settings; the standalone CLI runtime request does not. Game policy and power state still affect subsequent decisions.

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

## Verify a game configuration change

For an illustrative package, the CLI sequence is:

```sh
auriyactl add-game com.example.game
auriyactl update-game com.example.game --fps 60 --mode performance
auriyactl list-games
auriyactl config validate
```

Run it only for the package you intend to configure; an already-added package returns an add error. Open that app, then compare `fg`, `get-pid`, `status`, and the session fields. Saving an entry makes it eligible; opening the wrong process or an unsupported display mode is a separate issue. [Game detection](/internals/game-detection/) follows the identity path.

## Use the optional HUD or Discord presence

The HUD is an app-owned window that needs overlay permission and its own service lifecycle. It can display a stream faster than policy ticks because the stats stream has a separate collector. Discord presence additionally needs configured account/client state, enabled preferences, network access, and permission to start its foreground service. Its two-second exit grace avoids reconnecting immediately on short game transitions.

Stopping either feature does not stop the daemon. Closing the main app screen does not necessarily stop an active foreground recording/presence service. Android battery restrictions can affect app services independently of native module startup.

## Update and confirm the running version

The manager checks release metadata, downloads a selected module ZIP or APK, and follows the corresponding installer. A module update stages new files and requests reboot; an APK-only update changes the manager. After the update, compare app and daemon version/protocol fields and test `ping`. A downloaded archive or a successful app installer screen alone does not identify the running daemon binary.

See [component internals](/architecture/components/) for the updater and app services, [module lifecycle](/architecture/module-lifecycle/) for installation, and [debugging](/development/debugging/) when versions or behavior disagree.
