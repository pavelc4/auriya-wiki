---
title: "Profile scheduler"
description: "Policy decision order, game entry, FAS actions, and cleanup."
---

`Daemon::decide` builds a `SystemSnapshot` and `PolicyContext`, then calls `PolicyEngine::evaluate` in `src/core/policy/mod.rs`. `Daemon::apply` executes the returned decision in `src/daemon/pipeline/apply.rs`.

## Decision order

| Condition | Decision |
| --- | --- |
| Screen off | `Powersave` |
| No foreground package | `NoForeground` |
| Battery saver and package not whitelisted | `Powersave` |
| Same package, valid process, whitelisted, FAS enabled and available | `SameAppFas` |
| Same package and valid process, without FAS eligibility | `SameAppMonitor` |
| New or invalidated game package with a focused PID | `EnterGame` |
| Unlisted package, or game without a usable PID | `NonWhitelisted` |

Screen-off is unconditional. Battery saver has a whitelist exception. The foreground override is resolved during ingestion before this policy runs. Waking from screen-off clears the effective previous package so game entry can run again.

## Entering a game

Game mode defaults to Performance. The apply path recognizes powersave, balance, and fast plus their aliases; unknown values also resolve to Performance. An empty game governor uses the balance governor. Effective DnD requires both the global and game switches.

Entry starts diagnostic session state, locks supported vendor controls, applies a supported thermal preset, sets FAS package/target state, and queues game notifications and GameManager mode. Profile application runs through a blocking worker. Refresh-rate changes, eBPF attachment, Wi-Fi/status-bar/touch/power switches, vibration, and rotation follow their configuration and capability checks.

The actuator queue processes accepted Binder commands in order. It can drop new commands when full. A queued refresh-rate request is therefore a requested state, not a confirmed display readback.

## FAS adjustments

For an eligible continuing game, `run_fas_pipeline` chooses the target and current profile's tuning, synchronizes probes, and runs the controller. `BoostGpu`, `BoostCpu`, and `BoostBalanced` map to their profile helpers. `Maintain` leaves scaling unchanged. `Reduce` returns toward the runtime default profile.

The controller uses a proportional control calculation in `src/core/fas/compute.rs`; it should not be described as a complete PID controller. Frequency, governor, and vendor helpers determine actual device effects.

## Leaving or suspending a session

Cleanup releases game actions, probes, vendor locks, display overrides, and process tracking as appropriate to the decision. Entering screen-off sends game exit and ends the diagnostic session. Waking causes re-entry for the foreground game. The event loop and timers are described in [architecture](/architecture/overview/).

Profile guards avoid some repeated writes, but a steady-state tick can still read files, publish state, or perform other work. An unchanged profile does not establish zero I/O or zero CPU usage.

## Errors and diagnostics

Profile failures are logged with diagnostic context. Tick errors are handled without terminating the event loop, with repeated identical errors debounced for 30 seconds. Check [debugging](/development/debugging/) for watchdog, DropBox, and device-support diagnostics.
