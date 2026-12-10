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
