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

## Know which artifact you installed

The flashable ZIP supplies the module lifecycle scripts and native binaries. The standalone APK supplies the manager. Installing an APK without the module cannot provide a running root daemon, and installing the module can succeed even if the optional APK installation was skipped.

Release filenames include version, commit count, short hash, and packaging type. An archive `.sha256` checks the downloaded ZIP; the installer also has binary checksums when supplied. These are different checks. If the installer reports that no checksum tool is available, it proceeds without that binary comparison. Download from the intended release and read the actual output rather than assuming every successful install performed verification.

## Verify each stage

| Stage | Evidence |
| --- | --- |
| Root-manager installation | Module appears enabled and installer output identifies deployed files |
| Boot launch | `auriya` process and daemon log exist |
| IPC startup | `auriyactl ping` receives the protocol response |
| Configuration | `config validate` and expected game entries |
| Optional features | Source-specific checks such as `binder probe`, `get-rates`, and eBPF attach logs |

If the CLI is not on PATH, use `/data/adb/modules/auriya/system/bin/auriyactl` from a root terminal. A missing app after a skipped install can be installed from the matching release APK; this is separate from changing native module files. If native startup failed, collect its evidence before reinstalling or clearing data.

During an update, preserve configuration and app exports you need. Existing TOML files are retained, so new shipped defaults do not replace old choices automatically. After reboot, compare app/daemon versions and revisit [first-run checks](/getting-started/first-run/).
