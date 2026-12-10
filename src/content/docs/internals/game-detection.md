---
title: "Game detection"
description: "Foreground callbacks, package resolution, eligibility, and process lifetime tracking."
---

## Where the foreground package comes from

`src/platform/binder/observer.rs` registers a native process observer with Android. `src/daemon/engine/loop.rs` receives its process events and resolves package/PID information, using a blocking worker for package lookup. It updates `SystemStatusCache` and triggers a policy tick.

During ingestion, `INJECT <package>` takes priority over the status cache. If the cache lacks a package, the Android path can query the current foreground task. Process discovery uses `src/platform/common/procfs.rs`; whitelisted games use deeper package-process discovery, while steady unlisted apps can reuse a validated PID.

`CLEAR_INJECT` removes the override. Injection changes the selected identity but does not create a process or guarantee a valid game PID.

## Eligibility and identity

The whitelist is an exact-name `HashSet` built from `gamelist.toml`. A game session needs a whitelisted package and process state usable by policy. Blacklist handling can separately prevent eBPF attachment even when the app is monitored.

`is_pid_valid` checks process existence. `verify_pid_package` checks the command line against the expected package. The pipeline uses these checks when reusing cached PID state. Package matching in process discovery and package eligibility in the whitelist are separate operations.

## Process lifetime

`PidTracker` in `src/core/pid/tracker.rs` tries a pidfd and waits for process exit. When that path is unavailable it checks `/proc` at 150 ms intervals. An eventfd wakes the watcher when tracking is dropped. Exit notification uses `try_send(DaemonEvent::PidExited(pid))`; a later tick still checks liveness if the notification cannot be queued.

The event loop reacts to process events as well as periodic timers. Callback arrival, package resolution, and policy work take time, so this path has no guaranteed zero-latency response.

## Session transitions

A continuing eligible game uses FAS or monitoring. A newly selected game enters its profile. A missing/invalid process, an unlisted app, or no foreground changes the cleanup/default path. Screen-off selects powersave and emits game exit; waking resets the effective previous package to re-enter the foreground game.

See [policy order](/internals/profile-scheduler/), [data flow](/architecture/data-flow/), and [blacklist](/reference/blacklist/).
