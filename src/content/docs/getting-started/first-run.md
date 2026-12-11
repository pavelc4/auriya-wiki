---
title: "First run"
description: "Connect the manager, check daemon health, and enable optional features."
---

## Connect the manager

After installation and reboot, open Auriya and grant root access. The boot service starts the daemon independently of the app. Root access is needed to manage privileged configuration and daemon operations; the app can try a direct socket for telemetry.

Check that the app shows current daemon information before changing a profile. A root terminal can verify the connection:

```sh
auriyactl ping
auriyactl status
auriyactl config validate
```

`ping` should report `PONG` through the CLI's status message. If the daemon is unreachable, use [debugging](/development/debugging/) before changing tuning.

## Enable optional features

Add the game package in the manager and choose its profile. Review notification and battery-optimization prompts when using background services. The floating HUD needs overlay permission. Recording preferences are app settings and are separate from the daemon's game-profile TOML.

Open a configured game, then inspect telemetry. Missing FPS, temperatures, or GPU fields can reflect unsupported data sources. Compare with `auriyactl doctor` and [telemetry limits](/reference/stats-api/).

Continue with [configuration](/getting-started/configuration/) and [performance tuning](/getting-started/performance-tuning/).

## Establish a baseline before a game session

Read the daemon version/protocol, current profile, foreground package, and available sources. Missing GPU memory or a null thermal field is different from a measured zero. The manager tries direct local telemetry first and uses a root CLI fallback if it cannot connect; neither path needs an internet connection for ordinary local stats.

Add one known game package, choose a supported single FPS target, and leave optional device switches at values you understand. Open the game and compare `auriyactl fg` with `get-pid`, then inspect `session.is_game` and the FPS source. A game entry can exist without a matching live process, and monitoring can exist outside a game session.

## Understand what each visible control changes

| Control | Owner |
| --- | --- |
| Profile selection | Manager sends runtime request and persists modeled default mode |
| Game editor | Manager rewrites game-list TOML; daemon watcher reloads it |
| HUD metrics/layout | App preferences and overlay service |
| Auto-record per package | App preferences and recorder, not a daemon TOML flag |
| Live stats | Daemon source/collector plus app display formatting |
| Update check/Discord | Optional networked app features with their own lifecycle |

Turn the screen off and on after the initial test if you want to check session restoration: screen-off selects Powersave, and wake forces game re-entry. Exiting to another app should release game-owned actions according to policy. Capture logs if a lock/refresh request remains; a cached UI status alone cannot confirm or disprove the device state.

When using recordings, save a short test and inspect the exported CSV before relying on a long capture. Session summaries operate on sampled FPS, with filtering/snapping described in [telemetry](/reference/stats-api/). Enable HUD, recording, and Discord one at a time when diagnosing their independent app-service behavior.
