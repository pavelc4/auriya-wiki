---
title: "Installation"
description: "Install the Auriya root module and verify boot startup."
---

## Install the module

1. Check [requirements](/getting-started/requirements/): Android 13 or newer, arm64, and a supported root manager.
2. Download the module ZIP from [GitHub releases](https://github.com/pavelc4/auriya/releases). The release package includes the daemon, CLI, manager APK, and configuration templates.
3. Install the ZIP through Magisk, KernelSU, or APatch. Read the installer output before rebooting.
4. Reboot, open Auriya, and grant root access when prompted.

The installer rejects an unsupported architecture or Android API level. A checksum mismatch aborts installation when checksum verification runs. The manager APK installation is attempted with `pm install -r -d -g`; failure is reported as a skipped manager install, while daemon deployment can continue.

## Configuration and updates

The installer seeds settings, game-list, and blacklist files in `/data/adb/.config/auriya/` only when absent. Updating the module preserves your files. Review [configuration](/getting-started/configuration/) when adopting new keys or defaults.

## After reboot

`module/service.sh` starts the daemon after Android boot, using installed configuration paths internally. It checks process and socket existence. To test the IPC response, run from a root terminal:

```sh
auriyactl ping
auriyactl doctor
```

If startup fails, inspect `/data/adb/auriya/daemon.log` and any `boot_error.log`. See [debugging](/development/debugging/), [first run](/getting-started/first-run/), and [module lifecycle](/architecture/module-lifecycle/).
