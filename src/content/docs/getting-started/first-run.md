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
