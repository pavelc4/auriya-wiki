---
title: "Uninstall"
description: "Remove the module and preserve any configuration or diagnostics you need."
---

## Before removal

Export recordings you want to keep and back up configuration if needed. Removal deletes `/data/adb/.config/auriya/`, `/data/adb/auriya/`, and the manager app. Exported files outside those locations should be checked separately.

## Remove through the root manager

Mark Auriya for removal in Magisk, KernelSU, or APatch and follow that manager's reboot instructions. `service.sh` checks removal markers after Android boot and can invoke `uninstall.sh`.

The uninstall script stops the daemon with TERM, waits up to five seconds, then uses KILL if needed. It force-stops and attempts to uninstall release/debug manager packages, removes the socket and configuration/log directories, deletes Auriya's KernelSU/APatch binary symlinks, and clears matching temporary files.

The script tries PackageManager uninstall forms in sequence. It does not implement a timed three-retry loop. Wait for `Auriya uninstall complete. Safe to reboot.` if the cleanup output is visible before rebooting again.

See `module/uninstall.sh` and [module lifecycle](/architecture/module-lifecycle/) for the source behavior.

## What is removed and what to check afterward

Daemon configuration and its captured thermal default are removed with `/data/adb/.config/auriya/`. Native logs, local forensic reports, and lock/marker files are removed with `/data/adb/auriya/`. PackageManager removal targets release and debug manager packages, including their private preferences/recordings according to Android's uninstall behavior.

Exported CSV files in `Download/auriya/` and `AuriyaLogs.tar.gz` are outside those directories. Check them separately when deciding what to retain. Temporary cleanup also matches `/data/local/tmp/auriya*`, which includes OTA staging evidence.

After the root manager completes removal and reboot, check that the module is absent and no `auriya` daemon responds. Removing only the manager APK leaves a separately installed native module intact. Disabling a module is also different from uninstalling: configuration and diagnostics can remain for later re-enabling.

Restoration before process exit is best effort and can be interrupted by forced termination. Uninstall is not a replay of every previous sysfs value. If you are removing Auriya to diagnose a device-state issue, preserve the before/after evidence and compare again after the ROM's reboot initialization.
