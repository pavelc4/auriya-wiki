---
title: "Command reference"
description: "Daemon control, telemetry, configuration checks, and hardware diagnostics with auriyactl."
---

## Invocation

```text
auriyactl [--socket <path>] <subcommand> [arguments]
```

`--socket` / `-s` defaults to `/dev/socket/auriya.sock`. Run `auriyactl --help` or a subcommand's `--help` for the installed binary's arguments. Commands that inspect hardware or configuration may operate locally rather than through the selected socket.

## Daemon and profiles

| Command | Purpose |
| --- | --- |
| `status` | Daemon status and available telemetry |
| `ping` | Check the daemon's IPC response |
| `get-pid` | Inspect the daemon PID |
| `enable`, `disable` | Update the daemon context's enabled flag |
| `reload` | Request game-list, balance-governor, and WALT refresh through IPC |
| `restart` | Stop and relaunch locally through the module service |
| `set-profile <mode>` | Select `fast`, `performance`, `balance`, or `powersave` at runtime |
| `set-governor <name>` | Change the current/default balance governor |
| `set-fps <fps>`, `get-fps` | Set an existing controller's target or inspect FPS |
| `get-rates` | Query supported display refresh rates |
| `add-game <package>`, `remove-game <package>`, `list-games` | Manage the game list |
| `update-game <package>` | Update `--mode`, `--fps`, `--fps-array`, `--refresh-rate`, `--governor`, or `--dnd` |
| `walt [status\|on\|off\|auto]` | Inspect or control supported WALT tuning |
| `thermal [status\|preset <name>\|restore]` | Inspect Thermal HAL / vendor sconfig, apply a preset, or restore stock |

Runtime profile requests do not rewrite global settings. See [settings reload](/reference/settings/#reload-behavior) and [game-list fields](/reference/gamelist/).

## Diagnostics and telemetry

| Command | Options or purpose |
| --- | --- |
| `doctor` | Health checks for daemon, Binder, HALs, eBPF, configuration, and crash markers |
| `doctor --hw-dump` | Detailed hardware, sysfs, WALT, and kernel bring-up report |
| `fg` | Foreground task, game eligibility, GameManager mode, refresh rate, and available GPU memory |
| `config [show\|validate\|path]` | Read installed configuration, validate input, or show paths |
| `info` | Hardware/SoC and eBPF capabilities |
| `stats` | One snapshot; `--json` returns raw JSON, `--stream` keeps streaming, `--interval-ms` sets the stream interval |
| `monitor` | Live display; `--oneline` / `-1` gives lines, `--interval-ms` / `-i` sets interval |
| `log` | Recent daemon log; `--follow` / `-f`, `--lines` / `-n`, `--clear`, `--crash`, or `--dropbox` |
| `list-packages` | Installed package listing |
| `set-log <level>` | Live tracing level: `trace`, `debug`, `info`, `warn`, or `error` |
| `inject <package>`, `clear-inject` | Set or clear a test foreground override |

## Binder commands

`auriyactl binder` exposes `probe`, `display`, `thermal`, `memtrack [pid]`, `game`, `dnd`, `rate`, `wifi`, `touch`, `statusbar`, `power`, `vibrator`, `window`, `power-save`, `toast`, and `broadcast`. Their availability depends on Android services and vendor implementations. There is no `binder test` subcommand in the current parser.

Use each command's `--help` before a state-changing request. For example, `binder game` takes an action, a package, and an optional value; `binder broadcast` takes an action and repeatable `--extra key=value` arguments.

## Restart behavior

`auriyactl restart` runs locally. It sends TERM, waits two seconds, sends KILL, removes the legacy `system_status` file, renames `daemon.log` to `daemon.log.old`, then starts `service.sh` with output appended to `restart.log`. The IPC `RESTART` handler has a separate implementation. See [IPC lifecycle](/internals/ipc-protocol/#configuration-lifecycle).

Sources: `src/cli/app/commands.rs`, `src/cli/app/mod.rs`, `src/cli/commands/`, and `src/daemon/ipc/commands.rs`.
