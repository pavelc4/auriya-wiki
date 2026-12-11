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

## Boot sequence and readiness

<figure class="architecture-diagram sequence-diagram" tabindex="0" role="region" aria-label="Boot and readiness sequence, scroll to read all participants">
  <img class="diagram-light" src="/diagrams/boot-en-light.svg" width="1030" height="1087" alt="Root manager starts service.sh, which waits for boot and launches auriya. Rust startup checks root and instance lock, loads files, prepares Android observers and engine workers, and starts IPC. The script checks file/process existence; a client PING tests protocol responsiveness." />
  <img class="diagram-dark" src="/diagrams/boot-en-dark.svg" width="1030" height="1087" alt="Root manager starts service.sh, which waits for boot and launches auriya. Rust startup checks root and instance lock, loads files, prepares Android observers and engine workers, and starts IPC. The script checks file/process existence; a client PING tests protocol responsiveness." />
  <figcaption>Script readiness and a successful IPC exchange are separate observations. <a href="/diagrams/boot-en-light.svg">Open full diagram</a>. <a href="/diagrams/boot-en.mmd">Mermaid source</a>.</figcaption>
</figure>

## Runtime and updates

`src/main.rs` installs panic/signal diagnostics, checks root, takes a file lock, and loads configuration before starting the engine. The engine handles termination signals and staged module updates, releasing session overrides during graceful shutdown. The manager app can connect after startup; it is not required to start the daemon.

## Removal

`module/uninstall.sh` sends TERM to the daemon, waits up to five seconds, then escalates to KILL. It removes both `dev.auriya.app` and `dev.auriya.app.debug` when installed, deletes the socket, configuration, logs, binary symlinks, and matching temporary files. It asks the user to wait until cleanup finishes before rebooting.

Export recordings or diagnostics you want to keep before uninstalling. App removal and deletion of `/data/adb/auriya/` remove local evidence used for troubleshooting.

## Installer decisions and partial success

The installer runs architecture/SDK validation before extraction and aborts if the daemon payload is absent. Checksum verification reads `checksums.sha256` or the older daemon-only checksum form. It tries `sha256sum`, then `shasum -a 256`; without either tool it prints a skip message. Missing checksums or skipped verification must not be described as a completed integrity check.

APK installation is optional at this stage: failure prints `Manager install skipped`, and the module can still complete. CLI deployment is conditional on its payload file. A module that boots its daemon but lacks the app or CLI can therefore reflect incomplete packaging or an installer substep, not a Rust startup failure.

Configuration seeding prefers the staged `config/` directory, then `toml/`, then the module root. It moves each template only when the installed file is absent. This preserves customized files across updates, including values from an older schema. The installer then removes staging directories and applies root ownership plus executable/file permissions.

## Boot launch code and readiness

The actual daemon launch in `module/service.sh` is:

```sh
if command -v setsid >/dev/null 2>&1; then
  setsid "$AURIYA_BIN" >> "$LOGDIR/daemon.log" 2>&1 &
else
  nohup "$AURIYA_BIN" >> "$LOGDIR/daemon.log" 2>&1 &
fi
```

`setsid` detaches the session; `nohup` is the fallback. The binary is resolved from the module path, KernelSU/APatch paths, `/system/bin`, then PATH. The script attempts SELinux rule application with the available root-manager tool and suppresses its errors. A policy file's presence does not prove every rule was accepted.

Before launch, the service sends TERM to old `auriya` processes, waits up to three one-second checks, and uses KILL if necessary. This differs from the uninstall script's five-second wait and the CLI restart's two-second wait. After launch, readiness checks only `pidof` and a socket file. Even `socket pending` can exit the script successfully when the process is alive. Use an actual `PING` for protocol readiness.

## Updates while the daemon is running

The engine's module-update watcher can signal `DaemonEvent::ModuleUpdate`, triggering graceful cleanup and exit so staged installation can proceed. The manager's detached OTA installer reports through `/data/local/tmp/auriya-ota.status` and `auriya-ota.log`; the [component page](/architecture/components/#update-check-and-installation) explains its checksum and process-lifetime limits.

The app APK, module files on disk, and a currently running native process are different versions until their respective installation/restart steps complete. Compare daemon metadata and app version after reboot. An app-only update does not install the root module.

During graceful exit, the daemon attempts session/device restoration and marks a clean shutdown. A fatal signal, forced KILL, or failed restoration can leave a different result. The next boot's guards and logs help distinguish an orderly stop, an unclean exit, and a startup failure. Removal additionally uninstalls app data, clears module config/log state and `/data/local/tmp/auriya*`, and removes binary symlinks; external CSV/archive exports have their own lifecycle.
