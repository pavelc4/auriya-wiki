---
title: "Profile scheduler"
description: "Policy decision order, game entry, FAS actions, and cleanup."
---

`Daemon::decide` builds a `SystemSnapshot` and `PolicyContext`, then calls `PolicyEngine::evaluate` in `src/core/policy/mod.rs`. `Daemon::apply` executes the returned decision in `src/daemon/pipeline/apply.rs`.

## Decision order

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Policy decision branches, scroll to follow all paths">
  <img class="diagram-light" src="/diagrams/policy-en-light.svg" width="1106" height="2197" alt="Screen off selects powersave; absent foreground selects cleanup; battery saver exempts whitelisted games. A continuing valid game uses FAS or monitoring. A newly selected game with a PID enters its profile, and other packages follow the default cleanup path." />
  <img class="diagram-dark" src="/diagrams/policy-en-dark.svg" width="1106" height="2197" alt="Screen off selects powersave; absent foreground selects cleanup; battery saver exempts whitelisted games. A continuing valid game uses FAS or monitoring. A newly selected game with a PID enters its profile, and other packages follow the default cleanup path." />
  <figcaption>Branches follow `PolicyEngine::evaluate`; effects belong to `Daemon::apply`. <a href="/diagrams/policy-en-light.svg">Open full diagram</a>. <a href="/diagrams/policy-en.mmd">Mermaid source</a>.</figcaption>
</figure>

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

### Target selection before the controller runs

`run_fas_pipeline` in `src/daemon/pipeline/fas.rs` selects the target configuration in this order:

1. A floating/freeform window selects a single 30 FPS target, regardless of the game's configured target.
2. A game with `target_fps` uses that single value or array.
3. Without an explicit target, the daemon uses supported display rates, removing values above an applied refresh-rate limit. An empty result falls back to 60.

The 30 FPS rule changes FAS's control target. It is not an instruction to a game engine that guarantees a 30 FPS cap. Floating-window detection itself uses the [bounds heuristic](/internals/binder-ipc/#foreground-task-and-screen-state).

`FrameBuffer::detect_target_fps` selects a target from the configured values using its long-window rate. A single target is retained unless the measured rate falls below `(target / 2).clamp(15, 30)`. An array uses the first value whose rate plus 3 covers the current rate, falling back to the largest value. Its low-rate cutoff is the first configured value minus 10, with a minimum of 10. For an illustrative sorted array `[30, 60, 90]`, a 48 FPS estimate selects 60 and a 62 FPS estimate still selects 60.

This permits different game pacing modes without forcing the highest target throughout loading screens. Changing a selected target clears control history and restarts readiness; received telemetry history is retained by `reset_governor`.

### Frame input, warmup, and controller states

The frame source drains the broadcast stream described in [Kala](/internals/kala-research/). It accepts durations from 3 ms inclusive to below 500 ms. With no new event, the controller can push one interval derived from a valid fallback FPS. If neither is available and 100 ms have elapsed since the last real push, it adds a synthetic control duration capped at 500 ms.

`FrameBuffer` stores up to `target_fps * 5` durations, or `144 * 5` before a target is selected. Long-window FPS is `count / total_seconds`; short-window FPS uses up to one target's worth of the newest durations. The buffer becomes usable after 500 ms and at least five durations.

| State | Entry and behavior |
| --- | --- |
| `NotWorking` | No usable buffer/target, reset, package change, or target reconfiguration; returns `Maintain` unless thermal reduction applies |
| `Waiting` | A usable buffer with a target starts a three-second waiting period |
| `Working` | A later controller call sees that waiting period complete and enables the proportional decision |

Timing is checked on controller calls, not by a hard real-time timer. A newly usable buffer does not make frequency control start on that exact millisecond. Package handover clears governor history and bottleneck state while retaining received telemetry; `reset()` clears the complete session state.

### Proportional calculation with units

The pure calculation in [`compute.rs`](https://github.com/pavelc4/auriya/blob/941a546af9e2383993fee3ef8066e2c889d5be6a/src/core/fas/compute.rs) is:

```rust
pub fn compute_control_khz(last_frame: Duration, adjusted_target_fps: f64, kp: f64) -> f64 {
    let normalized_ns = last_frame.as_nanos() as f64 * adjusted_target_fps;
    let error_ns = normalized_ns - 1_000_000_000.0;
    error_ns * kp
}
```

The controller sets `adjusted_target_fps = max(target + offset - margin, 1)` and uses `kp = 1.5e-4`. At the adjusted target, frame duration multiplied by target rate equals one second in nanoseconds, so error is zero. A longer duration makes the signal positive; a shorter duration makes it negative. There is no accumulated integral term or derivative term.

For a worked example with target 60, margin 2, offset 0, and a 25 ms interval, the adjusted target is 58. The normalized value is `25,000,000 * 58 = 1,450,000,000`, so the signal is `450,000,000 * 0.00015 = 67,500`. This crosses the positive 50,000 threshold. The example illustrates the formula and is not a benchmark.

Despite the `control_khz` name, this implementation uses the number to select a discrete action. It does not add exactly 67,500 kHz to a frequency node. Raising the margin subtracts more FPS from the adjusted target and lowers the control signal for the same interval; it relaxes this calculation's target. The actual per-mode values come from [settings](/reference/settings/).

### CPU utilization offset

`UtilSampler` reads aggregate `/proc/stat` CPU counters, treating idle plus iowait as idle, and calculates busy time from deltas. It caches a sample for one second. The controller adjusts its FPS offset according to the returned utilization:

| Utilization | Offset operation |
| --- | --- |
| At most 10% | Reset to zero |
| Above 10% through 55% | Subtract 0.1 |
| From 65% upward | Add 0.1 |
| Between 55% and 65% | Keep the prior offset |

The result is clamped between -3 and 0 FPS. The sampler can return a cached utilization on repeated calls, and the offset operation still happens on those controller calls. This is coarse system utilization, not a direct measurement of the game's rendering thread or GPU saturation.

### Bottleneck heuristic and action thresholds

`BottleneckDetector` examines up to 60 recent control durations. Fewer than three durations produce `Unknown`. If the mean duration meets the unadjusted target interval, the raw class is `Balanced`. Otherwise it computes `CV = population_standard_deviation / mean`. A CV below the configured threshold selects `Gpu`; a CV at or above it selects `Cpu`.

This is an interval-variation heuristic. It does not measure shader occupancy, GPU busy counters, or a critical CPU thread. Stable slow frames can have causes other than GPU saturation. Synthetic stall durations also affect the control history used by this classifier.

The first class replaces `Unknown` immediately. Later differences increment a counter, while a return to the current class resets it. Once the counter reaches `debounce_frames`, the current raw class is accepted. The counter advances per classification call, not once for every interval drained, and does not require every intervening alternative class to be identical.

`decide_action` uses the following rules:

| Condition | Action |
| --- | --- |
| Long-window FPS below target minus 2, or signal above 50,000 | Boost according to the bottleneck class |
| No boost condition and signal below -50,000 | `Reduce` |
| Neither threshold reached | `Maintain` |

GPU class selects `BoostGpu`; CPU selects `BoostCpu`; Balanced and Unknown select `BoostBalanced`. Turning off `dynamic_governor.enabled` bypasses classification and uses Balanced. Capability detection converts unsupported CPU/GPU-specific boosts to `BoostBalanced`; existence-based detection does not prove all subsequent writes will succeed.

### Thermal reduction and applying the action

Every controller tick reads the maximum available temperature through `ThermalCollector`. A value strictly greater than the active thermal threshold returns `Reduce` before the working-state check. Missing temperature is represented as zero for this comparison, so absence of data must not be interpreted as proof of a cool device.

The daemon can send a corresponding ADPF hint when a hint session exists. `BoostGpu` calls the GPU boost helper, `BoostCpu` calls the CPU helper, and `BoostBalanced` calls the performance helper. Their application is guarded by `last.profile_mode`: an already-Performance state can skip a later boost. A logged action does not establish a new frequency write on every tick.

`Reduce` restores the current runtime default, which can itself be Performance or Fast. It is not guaranteed to step the GPU down one operating point or force Powersave. Device actions and partial failures are detailed in [system tweaks](/internals/system-tweaks/).

## Leaving or suspending a session

Cleanup releases game actions, probes, vendor locks, display overrides, and process tracking as appropriate to the decision. Entering screen-off sends game exit and ends the diagnostic session. Waking causes re-entry for the foreground game. The event loop and timers are described in [architecture](/architecture/overview/).

Profile guards avoid some repeated writes, but a steady-state tick can still read files, publish state, or perform other work. An unchanged profile does not establish zero I/O or zero CPU usage.

## Errors and diagnostics

Profile failures are logged with diagnostic context. Tick errors are handled without terminating the event loop, with repeated identical errors debounced for 30 seconds. Check [debugging](/development/debugging/) for watchdog, DropBox, and device-support diagnostics.

When replaying a problem, keep the source intervals, selected target, offset, margin, temperature availability, bottleneck class, raw action, capability fallback, and prior profile together. A single FPS number cannot reproduce all those decisions. Pure policy and control tests can run on the host; sysfs writes, framework effects, and thermal responses need a device.
