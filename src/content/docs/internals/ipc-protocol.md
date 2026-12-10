---
title: "IPC protocol"
description: "Text request grammar, plain-text replies, stats streams, and supported commands."
---

## Transport

The daemon binds `/dev/socket/auriya.sock` as a Unix stream socket and attempts mode `0666`. Android SELinux policy still affects access. It sends `OK AURIYA IPC\n` on connection. Send one UTF-8 text command per newline. Command tokens are case-sensitive; selected argument values are normalized.

After trimming, a command longer than 256 bytes receives `ERR input too long`. This check happens after reading the line. Unknown commands receive `ERR unknown command (try HELP)`. Multiple commands can share a connection.

```text
OK AURIYA IPC
PING
PONG
QUIT
BYE
```

This shows an exchange: the client sends `PING` and `QUIT`; the server sends the other lines.

## Command grammar and aliases

| Command | Alias or accepted form | Arguments |
| --- | --- | --- |
| `HELP` | `?` | None |
| `PING`, `STATUS`, `ENABLE`, `DISABLE`, `RELOAD`, `RESTART`, `QUIT` | Same token | None |
| `GETPID` | `GET_PID` | None |
| `SETLOG` | `SET_LOG` | `TRACE`, `DEBUG`, `INFO`, `WARN`, or `ERROR` |
| `INJECT` | Same token | Package |
| `CLEAR_INJECT` | `CLEARINJECT` | None |
| `SET_PROFILE` | `SETPROFILE` | `PERFORMANCE`, `BALANCE`, `POWERSAVE`, `FAST`; aliases `1`, `2`, `3`, `4`, and `FAS` for Fast |
| `SET_GOVERNOR` | `SETGOVERNOR` | Governor name |
| `SET_FPS` | `SETFPS` | Unsigned integer |
| `GET_FPS` | `GETFPS` | None |
| `GET_SUPPORTED_RATES` | `GETRATES` | None |
| `GET_STATS` | `GETSTATS` | None |
| `STREAM_STATS` | `STREAMSTATS` | Optional interval in ms |
| `ADD_GAME` | `ADDGAME` | Package |
| `REMOVE_GAME` | `REMOVEGAME` | Package |
| `UPDATE_GAME` | `UPDATEGAME` | Package followed by supported `key=value` tokens |
| `GET_GAMELIST` | `GETGAMELIST` | None |
| `LIST_PACKAGES` | `LISTPACKAGES` | None |
| `WALT STATUS` | `WALT_STATUS` | None |
| `WALT ON` | `WALT ENABLE`, `WALT_ENABLE` | None |
| `WALT OFF` | `WALT DISABLE`, `WALT_DISABLE` | None |
| `WALT AUTO` | `WALT_AUTO` | None |

The built-in `HELP` is a partial list. `Command::from_str` in `src/daemon/ipc/commands.rs` defines the accepted grammar.

## Status response

The first `STATUS` line includes:

```text
ENABLED={bool} BINDER={OPERATIONAL|UNAVAILABLE} PACKAGES={count} OVERRIDE={option} LOG_LEVEL={level} VERSION={version} PROTOCOL={number}
```

Optional telemetry lines report FPS/source, CPU cores and load, per-core data, GPU data, and CPU/GPU/battery temperatures. FPS sources are `ebpf`, `surfaceflinger`, `sysfs`, or `?`. `GETPID` returns package and tracked PID, with `None` when absent. `PING` returns `PONG`.

## State toggles and profile control

Mutations generally return `OK` plus their operation name. `ENABLE` and `DISABLE` update the context's atomic flag. `INJECT` sets a foreground override; `CLEAR_INJECT` clears it. `SETLOG` reloads the tracing filter. `SET_PROFILE` applies a profile under the profile lock and replies `OK SET_PROFILE {Mode}` on success. `SET_GOVERNOR` updates the governor and cached balance value. `SET_FPS` changes the existing FAS controller target when present.

These runtime commands do not all persist settings. Use [configuration](/getting-started/configuration/) for file ownership and [profile scheduling](/internals/profile-scheduler/) for subsequent policy decisions.

## Configuration lifecycle

`RELOAD` reloads the game list, balance governor, and WALT state, returning `OK RELOADED {count}` or an error. Full engine settings reload is triggered by the file watcher; see [settings reload](/reference/settings/#reload-behavior).

IPC `RESTART` clears the daemon log, spawns a delayed `service.sh` launch in a new session, and schedules process exit. On a successful spawn the handler returns without a reply, so the connection closes. This differs from the CLI's local [restart behavior](/reference/commands/#restart-behavior).

## Game-list mutations

`ADD_GAME`, `REMOVE_GAME`, and `UPDATE_GAME` modify shared state and save `gamelist.toml`. Responses are `OK <operation> <package>` or `ERR` with an operation/reason. `UPDATE_GAME` accepts `gov`, `dnd`, `fps`, `fps_array`, `rate`, and `mode`; it ignores unknown tokens. The wire parser does not expose every field in the Rust update type.

`GET_GAMELIST` returns a bare JSON array. `LIST_PACKAGES` tries Binder package listing, then `/data/system/packages.list`, and formats `package:<name>` lines. Its worker has a four-second response timeout. See [game-profile persistence](/reference/gamelist/#persistence).

## Telemetry streaming

`GET_STATS` returns a single JSON envelope. `STREAM_STATS` sends `STREAM_START`, then JSON lines until `STOP`, `QUIT`, EOF, or a write failure. The interval defaults to 1000 ms and is clamped to 200 through 5000 ms. Invalid numeric interval input uses 1000 ms. A stop command returns `STREAM_STOPPED`; an outer `QUIT` returns `BYE` and closes the connection.

See [telemetry](/reference/stats-api/) for exact fields and sampling limits. Sources: `src/daemon/ipc/`, `src/daemon/context/`, and `src/common/constants.rs`.
