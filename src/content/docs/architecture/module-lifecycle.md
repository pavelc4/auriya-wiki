---
title: "Module lifecycle"
description: "How the module is packaged, installed, started, updated, and removed."
---

## Packaging

`.github/actions/package-module/action.yml` copies the module template into `build/release/module/`. Configuration templates from `toml/*.toml` go into its `config/` directory. Rust binaries are staged in `libs/aarch64/`, the manager APK in `libs/app/auriya-app.apk`, and binary checksums in `checksums.sha256` beside the binaries.

The action requires the daemon binary. Missing CLI or APK files produce warnings. It builds `auriya-<version>-<commit-count>-<short-SHA>-<build_type>.zip` and a ZIP checksum. Release packaging also keeps a standalone `auriya-app.apk`. See [CI/CD](/development/ci-cd/) for workflow behavior.

## Installation

`module/customize.sh` checks for `arm64` and Android API 33 or newer before deploying the payload. It checks available binary checksums when a checksum tool is present, copies binaries to the module's `system/bin/`, and attempts `pm install -r -d -g` for the manager APK.

The installer seeds `settings.toml`, `gamelist.toml`, and `blacklist.toml` under `/data/adb/.config/auriya/` only when each file is absent. Existing configuration survives an update. It sets permissions, applies supported SELinux rules, creates KernelSU/APatch binary symlinks when their directories exist, and removes the staging payload.

## Boot startup

`module/service.sh` waits for `sys.boot_completed`. If it had to wait, it adds a three-second grace period. After that it checks removal markers, applies SELinux rules, resolves the daemon binary, refreshes symlinks, stops stale instances, and removes the old socket.

It launches the daemon without configuration flags, using `setsid` when available or `nohup` otherwise. Output is appended to `/data/adb/auriya/daemon.log`. The daemon loads its installed configuration paths internally.

The script checks process existence and socket existence for up to five seconds. A running process with a pending socket is reported separately. This probe does not send an IPC request; use `auriyactl ping` to check responsiveness.

## Runtime and updates

`src/main.rs` installs panic/signal diagnostics, checks root, takes a file lock, and loads configuration before starting the engine. The engine handles termination signals and staged module updates, releasing session overrides during graceful shutdown. The manager app can connect after startup; it is not required to start the daemon.

## Removal

`module/uninstall.sh` sends TERM to the daemon, waits up to five seconds, then escalates to KILL. It removes both `dev.auriya.app` and `dev.auriya.app.debug` when installed, deletes the socket, configuration, logs, binary symlinks, and matching temporary files. It asks the user to wait until cleanup finishes before rebooting.

Export recordings or diagnostics you want to keep before uninstalling. App removal and deletion of `/data/adb/auriya/` remove local evidence used for troubleshooting.
