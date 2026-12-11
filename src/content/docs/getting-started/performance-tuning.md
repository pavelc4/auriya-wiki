---
title: "Performance tuning"
description: "Choose game targets and compare changes using the available telemetry."
---

## Start with a supported target

Choose a game FPS cap the device can sustain, then select a compatible display refresh rate. A refresh-rate request does not unlock a game cap. Check `auriyactl get-rates`, the game's settings, and the actual telemetry before raising the target.

Game `mode` selects a baseline profile. Its governor and game switches determine the requested system behavior. FAS adds frame-driven decisions when Kala is available; an FPS value from another source does not establish that FAS is active.

## FAS tuning values

| Mode | Shipped margin, FPS | Shipped threshold, °C |
| --- | --- | --- |
| `powersave` | 5.0 | 80.0 |
| `balance` | 2.0 | 90.0 |
| `performance` | 1.0 | 95.0 |
| `fast` | 0.0 | 95.0 |

The controller subtracts margin from its target. Current session processing selects tuning for the active profile with `FasTuning::for_mode`; `fas.default_mode` supplies initial tuning. These thresholds are controller inputs, not recommended safe battery or skin temperatures. Sensor choice, ROM limits, and physical cooling still matter.

The shipped dynamic-governor values are `cv_threshold = 0.22` and `debounce_frames = 3`. Change them when investigating classification behavior, then compare the same workload. They do not promise a particular FPS or power saving.

## Per-game options

Use `target_fps`, `refresh_rate`, `mode`, and `cpu_governor` for the baseline. Enable DnD, Wi-Fi lock, status-bar lock, touch boost, Power HAL, rotation freeze, and vibration suppression only as needed. `thermal_preset` is a supported vendor `sconfig` override. Ceilings are global settings; there is no per-game `ceiling` key.

An absent FPS target uses display-rate candidates in the FAS pipeline. Rust also supports an array, but the current manager TOML parser only preserves a single integer. See [game profiles](/reference/gamelist/) before using arrays.

## Apply and compare

The settings watcher can retune an existing FAS controller. Restart to recreate the eBPF stream after changing its polling interval, or to construct a controller that was disabled at startup. See [reload limits](/reference/settings/#reload-behavior).

Change one setting at a time and replay the same game scene. Record FPS lows, frame-time deviation, temperature, and battery data when those sources are available. A fallback snapshot with one FPS sample cannot establish frame-time percentiles, and a short recording cannot establish long-session thermal behavior.

## Interpret the feedback before choosing a change

A larger FAS margin lowers its adjusted target. It makes the proportional calculation less demanding for the same interval; it is not an extra frequency boost. A smaller margin moves the calculation closer to the nominal target. The `Gpu`/`Cpu` class comes from variation in intervals, not direct proof of GPU or CPU saturation. See the [formula and worked example](/internals/profile-scheduler/#proportional-calculation-with-units).

`poll_interval_ms` limits a receive wait in the eBPF worker. It does not set the game's FPS or delay every available frame by that amount. `daemon.check_interval_ms` controls normal policy timing, while in-game policy uses its own 500 ms timer. The HUD/stream interval controls client sampling. Changing one of these should not be described as changing all three cadences.

If FPS approximately halves or quarters when the source changes, first inspect Kala's buffer recurrence and chosen symbol. If it rises above a game's reported rate, compare compositor/sysfs scope and display clamping. Tuning frequencies cannot repair an incorrectly interpreted measurement source.

## Run a repeatable comparison

Record the game scene/settings, target and refresh request, source, app/daemon version, starting temperature, charger state, and competing modules. Capture a baseline, change one parameter, and repeat with a comparable thermal starting state. Continue long enough to observe the issue you are evaluating, such as heat-related reduction or a scene transition.

Keep the original sampled CSV as well as the manager's summary. Its summary can trim loading/low-rate samples and snap to a dominant rate. Compare raw sample columns when judging a rare hitch; a pleasing average can coexist with a missed frame event, source handover, or fallback.

Battery current is a sampled sensor value whose sign and scaling follow the driver adapter. It is not an energy measurement over the run. Establishing battery/efficiency improvement requires a defined duration, comparable workload, and appropriate measurement beyond a single telemetry card.
