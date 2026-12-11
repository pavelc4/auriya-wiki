---
title: "Architecture overview"
description: "How Auriya's daemon, manager app, and CLI share work and state."
---

Auriya 2.2.2 runs a Rust daemon as root on Android 13 or newer. The Compose manager app and `auriyactl` are clients of that daemon. The module starts it at boot, so automatic profiles keep working when the app is closed.

## Follow a request through the system

| Question | Diagram and implementation |
| --- | --- |
| What crosses each process boundary? | [Communication map and payloads](/architecture/data-flow/#communication-map) |
| How does a command reach a helper and return a reply? | [IPC request sequence](/internals/ipc-protocol/#request-dispatch-and-response) |
| How do repeated JSON samples reach the app? | [Streaming sequence](/internals/ipc-protocol/#stream-exchange-and-stop) and [telemetry consumers](/reference/stats-api/#from-sensor-to-ui-and-recording) |
| How does Android report a foreground game? | [Binder callback and actuator sequence](/internals/binder-ipc/#callback-to-policy-and-device-action) |
| How do graphics events become a scaling decision? | [Kala frame path](/internals/kala-research/#execution-path-and-ownership) and [policy branches](/internals/profile-scheduler/#decision-order) |
| How do saved settings reach daemon memory? | [Configuration sequence](/getting-started/configuration/#save-and-reload-sequence) and [data ownership](/architecture/data-model/#serialization-and-ownership-map) |
| Who starts the daemon and checks readiness? | [Boot sequence](/architecture/module-lifecycle/#boot-sequence-and-readiness) |

## Runtime map

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Runtime diagram, scroll if needed">
  <img class="diagram-light" src="/diagrams/runtime-en-light.svg" width="424" height="637" alt="The manager and CLI connect to the Unix socket and shared context. System events drive daemon policy, whose FAS, profile helpers, and actuator worker call Android services and kernel interfaces." />
  <img class="diagram-dark" src="/diagrams/runtime-en-dark.svg" width="424" height="637" alt="The manager and CLI connect to the Unix socket and shared context. System events drive daemon policy, whose FAS, profile helpers, and actuator worker call Android services and kernel interfaces." />
  <figcaption>Runtime ownership and control direction. <a href="/diagrams/runtime-en-light.svg">Open full diagram</a>. <a href="/diagrams/runtime-en.mmd">Mermaid source</a>.</figcaption>
</figure>

## Runtime responsibilities

| Component | Owns | Source |
| --- | --- | --- |
| Daemon | Foreground tracking, policy, game sessions, hardware changes, and IPC | `src/daemon/` |
| Manager app | Configuration screens, HUD, session recordings, and app preferences | `android/app/` |
| Shared Kotlin package | Configuration models and TOML parsing inside the app module | `android/app/src/main/kotlin/dev/auriya/shared/` |
| CLI | Terminal commands, monitoring, and diagnostics | `src/cli/` |
| Root module | Installation, boot startup, and removal | `module/` |

`src/core/` contains configuration, policy, frame processing, telemetry, and profile logic. `src/platform/` contains Binder, CPU/GPU, thermal, and vendor adapters. Some current core modules call platform helpers, including profile application and stats assembly. These directories describe responsibilities; the implementation does not enforce a pure domain boundary throughout.

## Event loop and blocking work

`src/main.rs` uses `#[tokio::main]`, which selects Tokio's multithread runtime. `src/daemon/engine/loop.rs` runs the main `tokio::select!` loop. Each tick calls `ingest`, `decide`, and `apply`; the apply stage invokes FAS when policy requests it.

The event loop also wakes for Binder callbacks, PID exit, display and thermal events, configuration changes, module updates, and termination signals.

| State | Timer delay |
| --- | --- |
| Active game | 500 ms |
| Normal foreground use | `daemon.check_interval_ms`, shipped as 2000 ms and clamped to at least 100 ms |
| Screen off or battery saver | 2000 ms |

These are timer delays between iterations, not guaranteed sample periods. Events can trigger earlier ticks, and processing takes time.

`publish_telemetry` updates session state, then schedules CPU/GPU/thermal collection with `spawn_blocking`. An atomic flag allows one collection job at a time. Screen-off ticks skip that collection. FPS is sampled at most once per daemon tick and reused by its consumers. Game-list readers share an `Arc<GameList>` snapshot instead of cloning every entry on each tick.

`src/daemon/pipeline/actuator.rs` queues Binder actions on a dedicated thread. It processes accepted commands in FIFO order. The queue holds 64 commands; a full or closed queue logs a warning and drops the new command. Enqueuing an action does not confirm that Android applied it.

## Profiles and frame control

The available modes are `powersave`, `balance`, `performance`, and `fast`. Screen-off always selects powersave. Battery saver selects powersave for an unlisted foreground app; whitelisted games follow the game policy. Returning from screen-off forces the active game through entry again so its game state can be restored.

FAS construction needs the Kala stream's userspace setup to succeed; actual BPF loading and PID attachment happen later. An existing controller can use fallback FPS when eBPF yields no durations. The meter can fall back to a SurfaceFlinger listener and then sysfs, so an FPS reading alone does not establish that FAS is running. Hardware support and vendor behavior determine which actions take effect.

## Startup in execution order

`src/main.rs` installs panic and native signal diagnostics before reading configuration. It initializes tracing with an INFO filter so early errors can be recorded, checks effective UID 0, takes an instance file lock, and inspects previous exit markers. It attempts `oom_score_adj = -1000`, then loads the installed settings and game list. Configuration failures that propagate stop startup and create a boot-error report.

After configuration loads, the daemon clears stale boot-error/socket files, applies the configured logging filter, creates `DaemonConfig`, and enters `run_with_config`. The engine queries supported display modes, prepares status/cache channels, registers process/display/thermal observers and service-death watches, constructs `Daemon`, starts IPC and file watchers, then performs an initial tick before entering its select loop.

These operations have separate failure paths. Missing display modes can produce an empty mode cache while startup continues. A failed optional frame stream can leave FPS fallbacks and profile actions available. A root or instance-lock failure prevents the daemon from entering its loop. [Module lifecycle](/architecture/module-lifecycle/) covers the shell process that launches this binary.

## One tick and its shared state

The pipeline is deliberately explicit in `src/daemon/pipeline/mod.rs`:

```rust
let input = self.ingest();
let decision = self.decide(&input, gamelist);
self.apply(decision, &input, gamelist).await
```

Ingestion reads power/foreground identity and process candidates. Decision evaluates a pure `PolicyEngine` using those observations and the previous session. Application owns hardware effects, session entry/exit, probe synchronization, and the continuing FAS call. IPC handlers share selected state and locks through `DaemonContext`; they do not own the event loop's `Daemon` value.

Published telemetry can lag a just-changed session because hardware collection happens in a separate blocking job. A client may therefore read a new package with hardware metrics collected shortly before it. The wire snapshot carries no common acquisition timestamp that makes every field simultaneous.

## Failure domains and recovery

| Failure domain | Runtime consequence |
| --- | --- |
| App closes or its HUD stops | Root module daemon can continue applying automatic policy |
| Daemon exits | Clients lose the socket; app preferences and saved recordings remain separately persisted |
| Binder service restarts | Death handling attempts callback registration again; source-specific fallbacks can continue |
| Probe cannot attach or goes silent | Frame history may be unavailable; inspect fallback source and FAS state |
| Device node write fails | Some operations propagate errors, others log or ignore them; requested state is not universal readback |
| Settings change | Watcher reloads supported live state; stream construction settings may require restart |

There is no atomic transaction spanning Android services, all sysfs nodes, and app storage. Partial application and restoration must be understood per adapter. [System tweaks](/internals/system-tweaks/), [native Binder](/internals/binder-ipc/), and [telemetry](/reference/stats-api/) document those limits.

See [data flow](/architecture/data-flow/) for transport and sampling details, [components](/architecture/components/) for source locations, and [profile scheduling](/internals/profile-scheduler/) for policy decisions.
