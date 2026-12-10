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
