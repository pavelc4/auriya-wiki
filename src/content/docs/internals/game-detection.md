---
title: "Game detection"
description: "Foreground callbacks, package resolution, eligibility, and process lifetime tracking."
---

## Where the foreground package comes from

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Foreground and game identity path">
  <img class="diagram-light" src="/diagrams/game-en-light.svg" width="449" height="1344" alt="Callbacks populate cached identity. Ingestion prioritizes injection, discovers and validates candidate PIDs, then evaluates power, whitelist, and prior identity. PID tracking triggers later reevaluation." />
  <img class="diagram-dark" src="/diagrams/game-en-dark.svg" width="449" height="1344" alt="Callbacks populate cached identity. Ingestion prioritizes injection, discovers and validates candidate PIDs, then evaluates power, whitelist, and prior identity. PID tracking triggers later reevaluation." />
  <figcaption>Package choice, process discovery, and policy are separate steps. <a href="/diagrams/game-en-light.svg">Open full diagram</a>. <a href="/diagrams/game-en.mmd">Mermaid source</a>.</figcaption>
</figure>

`src/platform/binder/observer.rs` registers a native process observer with Android. `src/daemon/engine/loop.rs` receives its process events and resolves package/PID information, using a blocking worker for package lookup. It updates `SystemStatusCache` and triggers a policy tick.

During ingestion, `INJECT <package>` takes priority over the status cache. If the cache lacks a package, the Android path can query the current foreground task. Process discovery uses `src/platform/common/procfs.rs`; whitelisted games use deeper package-process discovery, while steady unlisted apps can reuse a validated PID.

`CLEAR_INJECT` removes the override. Injection changes the selected identity but does not create a process or guarantee a valid game PID.

### Selection code and foreground fallback

The package-selection branch in `Daemon::ingest` is:

```rust
let (initial_pkg, initial_source) = match override_pkg {
    Some(pkg) => (Some(pkg), "override"),
    None => match self.status_cache.focused_package() {
        Some(pkg) => (Some(pkg), "status_cache"),
        None => (None, "none"),
    },
};
```

If no package is available, the Android path tries `query_current_foreground_task`. It first asks the Binder `activity_task` adapter, then scans top-app cgroup/cpuset entries. The cgroup fallback reads process names, rejects ignorable system processes, and chooses the candidate with the highest cumulative CPU ticks. It reports `is_floating: false` because it has no window geometry.

The current foreground-query path does not launch `dumpsys`. A dumpsys parsing helper still exists for other uses and tests. Binder callback registration and its separate 1500 ms observer fallback are explained in [native Binder](/internals/binder-ipc/).

## Eligibility and identity

The whitelist is an exact-name `HashSet` built from `gamelist.toml`. A game session needs a whitelisted package and process state usable by policy. Blacklist handling can separately prevent eBPF attachment even when the app is monitored.

`is_pid_valid` checks process existence. `verify_pid_package` checks the command line against the expected package. The pipeline uses these checks when reusing cached PID state. Package matching in process discovery and package eligibility in the whitelist are separate operations.

### Normalizing Android process names

`parse_package_from_cmdline` reads the first NUL-terminated argument, removes a `:process_suffix`, trims whitespace, and rejects empty or placeholder names beginning with `<`. Illustrative bytes `com.example.game:renderer\0` normalize to `com.example.game`.

`verify_pid_package` first compares this normalized name. Its final fallback accepts a substring match anywhere in the command line, so this helper is a best-effort process lookup rather than a package ownership or authorization check. Whitelist lookup still uses the exact package string.

### Discovering multiple processes

The normal discovery order is top-app cgroups, foreground cgroups if no candidate matched, then `/proc` when no candidates were found. Both `/dev/cpuset/` and `/sys/fs/cgroup/` layouts are supported. Each candidate is checked against the package and deduplicated.

Whitelisted games use the deep variant, which also scans `/proc` when cgroups supplied fewer than two candidates. This helps find subprocesses such as `:renderer`. Candidates are sorted by cumulative `utime + stime` from `/proc/<pid>/stat`, descending, and the first PID becomes the primary candidate. Cumulative CPU time is a ranking heuristic; it does not prove which process is currently submitting graphics.

For an unchanged unlisted app, ingestion can reuse a cached PID after existence and package checks. A valid cached focused PID can also be merged into new candidates. The policy input considers process state valid if candidates exist or the current tracker is alive. [Policy evaluation](/internals/profile-scheduler/) decides whether those observations permit entry, FAS, or monitoring.

## Process lifetime

`PidTracker` in `src/core/pid/tracker.rs` tries a pidfd and waits for process exit. When that path is unavailable it checks `/proc` at 150 ms intervals. An eventfd wakes the watcher when tracking is dropped. Exit notification uses `try_send(DaemonEvent::PidExited(pid))`; a later tick still checks liveness if the notification cannot be queued.

The event loop reacts to process events as well as periodic timers. Callback arrival, package resolution, and policy work take time, so this path has no guaranteed zero-latency response.

The watcher owns its descriptors through `OwnedFd` and shares them with its thread through `Arc`. Dropping the tracker sets the stop flag, writes the eventfd, and joins the watcher. If eventfd creation or thread spawning fails, event-driven exit observation may be absent while tick-time liveness checks remain. The existence-only fallback is weaker than pidfd identity when a numeric PID is reused.

## Session transitions

A continuing eligible game uses FAS or monitoring. A newly selected game enters its profile. A missing/invalid process, an unlisted app, or no foreground changes the cleanup/default path. Screen-off selects powersave and emits game exit; waking resets the effective previous package to re-enter the foreground game.

See [policy order](/internals/profile-scheduler/), [data flow](/architecture/data-flow/), and [blacklist](/reference/blacklist/).

## Following a transition in diagnostics

For an illustrative `com.example.game`, opening the game produces a foreground callback, package normalization, candidate discovery, whitelist match, and `EnterGame`. Apply records the selected package and PID, synchronizes probes, and applies the game's settings. A later callback for an unrelated PID must not by itself clear this tracked game; the engine checks the event type and prior PID before resolving an exit.

Use `auriyactl get-pid` and `auriyactl status` with the `Ingest:` log line to compare the identity, source, candidates, floating flag, and screen state. If the package is correct but frames do not arrive, investigate attachment and [Kala](/internals/kala-research/). If the package is wrong, changing FPS tuning will not correct foreground selection.

Implementation: `src/daemon/pipeline/ingest.rs`, `src/platform/common/procfs.rs`, `src/core/pid/tracker.rs`, and `src/daemon/engine/loop.rs` at [Auriya `941a546`](https://github.com/pavelc4/auriya/tree/941a546af9e2383993fee3ef8066e2c889d5be6a).
