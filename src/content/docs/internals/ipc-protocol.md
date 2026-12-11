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

### Connection lifecycle and access boundary

`start_with_shutdown` removes an old socket path, binds a Tokio `UnixListener`, attempts the file mode, and spawns one task per accepted stream. Each task splits the stream into read/write halves, wraps the reader in `BufReader`, and processes lines until EOF or `QUIT`. Clients are independent; there is no single shared request/response stream for all clients.

The current listener does not inspect peer credentials or require an application token. Filesystem mode and Android SELinux policy determine who can reach it. Commands can change root-owned device state, so the socket is a local privileged control surface. The 256-byte grammar check occurs after `read_line` has allocated/read the line; it is not a pre-read network buffer limit. The listener also does not impose a global client-count limit or a general idle read timeout.

For deterministic single-shot shell use, send both the request and outer `QUIT`:

```sh
printf 'PING\nQUIT\n' | nc -U /dev/socket/auriya.sock
```

Do not half-close a streaming request immediately after sending it: EOF on the input is itself a stream-stop condition. Keep a persistent connection open until the client has received the desired samples.

## Request, dispatch, and response

<figure class="architecture-diagram sequence-diagram" tabindex="0" role="region" aria-label="IPC request sequence, scroll to read all participants">
  <img class="diagram-light" src="/diagrams/ipc-request-en-light.svg" width="846" height="1259" alt="Client connects and receives the greeting, sends SET_PROFILE PERFORMANCE, then the handler checks and parses it. The context takes a profile lock and calls platform helpers. Parser and helper errors return ERR; a poisoned lock can close the connection. Outer QUIT returns BYE." />
  <img class="diagram-dark" src="/diagrams/ipc-request-en-dark.svg" width="846" height="1259" alt="Client connects and receives the greeting, sends SET_PROFILE PERFORMANCE, then the handler checks and parses it. The context takes a profile lock and calls platform helpers. Parser and helper errors return ERR; a poisoned lock can close the connection. Outer QUIT returns BYE." />
  <figcaption>One command through `handle_client` and `DaemonContext::set_profile`. <a href="/diagrams/ipc-request-en-light.svg">Open full diagram</a>. <a href="/diagrams/ipc-request-en.mmd">Mermaid source</a>.</figcaption>
</figure>

The server writes its greeting before reading the first command. A client that sends a command immediately must still consume or identify that greeting. The Rust `IpcClient::connect` reads one greeting line; its single-request `send` writes the command, closes its write half, then reads until server EOF. Android's `fetchStats` instead sends `GET_STATS` and `QUIT`, then selects the first object-shaped line.

The current Android `sendCommand` helper reads only the first server line. That can be `OK AURIYA IPC`, which its profile caller accepts because it starts with `OK`. The greeting is not a command-specific success response. When diagnosing a profile change, check the subsequent daemon state and saved settings; this helper does not establish that `OK SET_PROFILE` was received.

| Request example | Handler route | Reply format |
| --- | --- | --- |
| `PING` | `Command::Ping` | `PONG` text line |
| `SET_PROFILE PERFORMANCE` | `DaemonContext::set_profile` | `OK SET_PROFILE Performance`, or `ERR SET_PROFILE` with a reason |
| `GET_STATS` | `DaemonContext::build_stats_json` | One JSON object envelope |
| `GET_GAMELIST` | `DaemonContext::get_gamelist` | Bare JSON array |
| `UPDATE_GAME com.example.game mode=balance` | `DaemonContext::update_game` | Text acknowledgement/error; illustrative package must already exist |

Sources: `src/cli/client.rs`, `src/daemon/ipc/handlers.rs`, `src/daemon/context/profile.rs`, and `android/app/src/main/kotlin/dev/auriya/app/data/stats/StatsModels.kt`.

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

The protocol is whitespace-tokenized text, without a JSON request envelope, request IDs, or shell-style quoting. Send `UPDATE_GAME com.example.game fps_array=30,60,90`, not a JSON object. This package is illustrative. Unknown update keys are ignored, so an `OK` response does not validate a misspelled key. Compare the resulting `GET_GAMELIST` after editing.

## Status response

The first `STATUS` line includes:

```text
ENABLED={bool} BINDER={OPERATIONAL|UNAVAILABLE} PACKAGES={count} OVERRIDE={option} LOG_LEVEL={level} VERSION={version} PROTOCOL={number}
```

Optional telemetry lines report FPS/source, CPU cores and load, per-core data, GPU data, and CPU/GPU/battery temperatures. FPS sources are `ebpf`, `surfaceflinger`, `sysfs`, or `?`. `GETPID` returns package and tracked PID, with `None` when absent. `PING` returns `PONG`.

## State toggles and profile control

Mutations generally return `OK` plus their operation name. `ENABLE` and `DISABLE` update the context's atomic flag. `INJECT` sets a foreground override; `CLEAR_INJECT` clears it. `SETLOG` reloads the tracing filter. `SET_PROFILE` applies a profile under the profile lock and replies `OK SET_PROFILE {Mode}` on success. `SET_GOVERNOR` updates the governor and cached balance value. `SET_FPS` changes the existing FAS controller target when present.

These runtime commands do not all persist settings. Use [configuration](/getting-started/configuration/) for file ownership and [profile scheduling](/internals/profile-scheduler/) for subsequent policy decisions.

`SET_FPS` waits at most 50 ms for the existing controller lock. The handler still replies `OK SET_FPS <value>` when no controller exists or that wait expires. `GET_FPS` returns measured FPS plus the controller target, with a target fallback of 60. This acknowledgement is not proof that a controller was created or a game cap changed.

## Configuration lifecycle

`RELOAD` reloads the game list, balance governor, and WALT state, returning `OK RELOADED {count}` or an error. Full engine settings reload is triggered by the file watcher; see [settings reload](/reference/settings/#reload-behavior).

IPC `RESTART` clears the daemon log, spawns a delayed `service.sh` launch in a new session, and schedules process exit. On a successful spawn the handler returns without a reply, so the connection closes. This differs from the CLI's local [restart behavior](/reference/commands/#restart-behavior).

## Game-list mutations

`ADD_GAME`, `REMOVE_GAME`, and `UPDATE_GAME` modify shared state and save `gamelist.toml`. Responses are `OK <operation> <package>` or `ERR` with an operation/reason. `UPDATE_GAME` accepts `gov`, `dnd`, `fps`, `fps_array`, `rate`, and `mode`; it ignores unknown tokens. The wire parser does not expose every field in the Rust update type.

`GET_GAMELIST` returns a bare JSON array. `LIST_PACKAGES` tries Binder package listing, then `/data/system/packages.list`, and formats `package:<name>` lines. Its worker has a four-second response timeout. See [game-profile persistence](/reference/gamelist/#persistence).

## Telemetry streaming

`GET_STATS` returns a single JSON envelope. `STREAM_STATS` sends `STREAM_START`, then JSON lines until `STOP`, `QUIT`, EOF, or a write failure. The interval defaults to 1000 ms and is clamped to 200 through 5000 ms. Invalid numeric interval input uses 1000 ms. A stop command returns `STREAM_STOPPED`; an outer `QUIT` returns `BYE` and closes the connection.

See [telemetry](/reference/stats-api/) for exact fields and sampling limits. Sources: `src/daemon/ipc/`, `src/daemon/context/`, and `src/common/constants.rs`.

### Stream exchange and stop

<figure class="architecture-diagram sequence-diagram" tabindex="0" role="region" aria-label="Telemetry stream sequence, scroll to read all participants">
  <img class="diagram-light" src="/diagrams/ipc-stream-en-light.svg" width="853" height="1018" alt="STREAM_STATS starts a private primed collector and sends JSON lines at the requested interval. STOP or stream QUIT returns STREAM_STOPPED and leaves the socket open; a later outer QUIT returns BYE and closes it." />
  <img class="diagram-dark" src="/diagrams/ipc-stream-en-dark.svg" width="853" height="1018" alt="STREAM_STATS starts a private primed collector and sends JSON lines at the requested interval. STOP or stream QUIT returns STREAM_STOPPED and leaves the socket open; a later outer QUIT returns BYE and closes it." />
  <figcaption>Control lines and JSON share the same persistent stream. <a href="/diagrams/ipc-stream-en-light.svg">Open full diagram</a>. <a href="/diagrams/ipc-stream-en.mmd">Mermaid source</a>.</figcaption>
</figure>

### Stream state is separate from command state

During `handle_stream_stats`, only `STOP` and `QUIT` have control meaning. Other incoming lines are read and ignored. A stop sends `STREAM_STOPPED` and returns to the outer command loop. In particular, `QUIT` inside the stream does not also produce `BYE` or close the outer session. Send another outer `QUIT` or close the connection if that is the intended lifecycle.

Each stream owns a `TelemetryHub`, primes its CPU delta baseline, and creates a Tokio interval with `MissedTickBehavior::Skip`. Hardware collection and JSON construction take time, so the interval is a requested cadence. Skipping missed ticks prevents a burst of stale catch-up samples. A write failure or reader EOF ends the stream.

The direct Android consumer opens the socket like this (excerpt from `StatsModels.kt`):

```kotlin
val sock = LocalSocket()
sock.connect(LocalSocketAddress(ConfigPaths.SOCKET_PATH, LocalSocketAddress.Namespace.FILESYSTEM))
```

It writes `STREAM_STATS <interval>`, ignores greeting/markers, parses lines beginning with `{`, and runs the flow on `Dispatchers.IO`. If direct connection fails, it starts `su -c` with `auriyactl stats --stream --json --interval-ms <interval>`. Closing the flow attempts `STOP`, closes the streams/socket, and destroys the fallback process. A later stream failure is not automatically converted into a second transport inside the same invocation.

### Parsing a client response

A client should check the greeting, distinguish `ERR` from data, and parse the format expected by the command. `GET_STATS` uses an object envelope; `GET_GAMELIST` and supported-rate queries use arrays; `STATUS` is multiple text lines. The JSON status alone does not prove a requested hardware change succeeded, and a stream snapshot contains fields sampled at different times.

For a custom client, retain line framing between reads because a Unix stream can split or combine writes. Parse complete newline-terminated responses, apply your own timeout/reconnect policy, and consult the reported daemon/protocol version before relying on fields. A command that encounters a propagated I/O/application error can close the handler without a formatted acknowledgement, so EOF must also be handled.
