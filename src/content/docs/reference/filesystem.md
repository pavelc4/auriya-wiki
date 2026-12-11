---
title: "Filesystem reference"
description: "Installed configuration, IPC, module payload, and diagnostic paths."
---

## Configuration and runtime state

| Path | Purpose |
| --- | --- |
| `/data/adb/.config/auriya/settings.toml` | Global settings |
| `/data/adb/.config/auriya/gamelist.toml` | Game profiles |
| `/data/adb/.config/auriya/blacklist.toml` | Custom probe exclusions |
| `/dev/socket/auriya.sock` | Daemon IPC socket; created with an attempted `0666` mode |

Configuration templates come from `toml/` and are staged under `config/` in the module ZIP. Installation preserves existing files. The socket transports text commands including `INJECT`, `GET_STATS`, and `SET_PROFILE`.

## Logs and diagnostics

All paths below are under `/data/adb/auriya/`:

| Name | Purpose |
| --- | --- |
| `daemon.log` | Main daemon log |
| `daemon.log.old` | Log renamed by the CLI restart path |
| `restart.log` | Service-launch output from CLI restart |
| `crash.log` | Panic crash report |
| `boot_error.log` | Startup failure report |
| `auriya.lock` | Single-instance lock |
| `alive.marker` | Runtime/previous-exit marker |
| `signal.marker` | Native signal evidence |
| `dropbox/` | Local forensic reports |

See [debugging](/development/debugging/) before restarting, clearing logs, or uninstalling when you need to preserve failure evidence.

## Installed module

`/data/adb/modules/auriya/` contains metadata, service/action/uninstall scripts, SELinux policy, and `system/bin/auriya` plus the CLI when packaged. The installer applies directory/file permissions and marks runnable scripts/binaries `0755`.

When KernelSU/APatch binary directories exist, installation and startup create Auriya symlinks under `/data/adb/ksu/bin/` and `/data/adb/ap/bin/`. Staging payload in `libs/` is removed after deployment; it is not a persistent second copy of the binaries or APK.

Sources: `src/common/constants.rs`, `src/core/config/path.rs`, `src/cli/commands/restart.rs`, and `module/` scripts.

## State with separate lifetimes

| Location | Owner and lifetime |
| --- | --- |
| `/data/adb/.config/auriya/thermal_default` | Captured vendor thermal restore value, retained across daemon restarts |
| App `filesDir/benchmark_sessions.json` | Private sampled session records owned by `BenchmarkRepository` |
| App preferences/cache | Theme/HUD/auto-record/update/Discord state, separate from daemon TOML |
| `/sdcard/Download/auriya/` | Exported benchmark CSV files |
| `/sdcard/Download/AuriyaLogs.tar.gz` | Diagnostic export produced by the manager |
| `/data/local/tmp/auriya-ota.zip` | Temporary OTA installation package |
| `/data/local/tmp/auriya-ota.status` and `auriya-ota.log` | Detached installer result and output |

`filesDir` is an Android app-private directory whose actual package path differs between release/debug installations and Android users. Use the app's export mechanism when a portable copy is needed. Installing only the APK does not create the native module's `system/bin` payload.

The socket and kernel maps are transient. The instance lock file's existence is not the lock itself; the process-held lock prevents a second instance. An alive/signal marker is evidence for startup diagnostics, not a client readiness protocol. Configuration `.tmp` files belong to a write/rename sequence and should not be mistaken for additional active profiles.

For backups, copy the three intended TOML files and preserve `thermal_default` when investigating stock restore state. Export app sessions and diagnostics separately. Logs, dumps, preferences, and credentials have different sharing needs; a generic copy of the entire app directory is not equivalent to a reviewed diagnostic export.
