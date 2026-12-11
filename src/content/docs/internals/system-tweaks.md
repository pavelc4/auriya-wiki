---
title: "System tweaks"
description: "Profile helpers, vendor controls, hardware support, and restoration behavior."
---

## Hardware paths and profiles

`src/core/profile/apply.rs` calls adapters under `src/platform/`. CPU controls live in `cpu/`, GPU handling in `gpu/mod.rs`, thermal zones and `sconfig` in `thermal/`, vendor tuning in `vendor/`, and shared memory/scheduler/storage/touch operations in `common/`.

| Profile/helper | Requested behavior |
| --- | --- |
| Performance | Online cached cores, set selected governor, enable boost, request vendor/GPU performance, apply supported touch/scheduler/memory changes, and optionally tune the game process |
| Fast | Uses the performance helper; FAS tuning supplies its zero-margin preset |
| Balance | Set the supplied governor, disable boost, request normal vendor/GPU state, and restore balanced touch/scheduler/memory settings |
| Powersave | Choose an available governor preferring schedutil or walt, disable boost, request powersave GPU and balanced scheduler/memory, and set swappiness to 60 |
| GPU boost | Request GPU performance mode |
| CPU boost | Set governor/boost/scheduler and optional process tuning, while requesting balanced GPU mode |

These are implementation requests. Some write errors are logged or ignored and others propagate. Missing nodes and a successful top-level result do not establish that every requested change took effect.

## Detection and caching

CPU paths, available governors, topology, vendor identity, and selected hardware paths are discovered and cached by their adapters. Device layouts differ. Use `auriyactl doctor --hw-dump` to inspect the current device rather than assuming a path or governor exists.

WALT settings are synchronized from global configuration. Per-game Power HAL, touch, Wi-Fi, DnD, status-bar, vibration, and rotation switches are handled by the daemon's game-session path. See [game profiles](/reference/gamelist/) and [Binder adapters](/internals/binder-ipc/).

## Vendor lock

`VendorLock` in `src/platform/vendor/lock.rs` reads existing fixed vendor toggles, saves their values when a write succeeds, and writes the configured values. `unlock_all` attempts to restore those saved values. The current implementation does not create bind mounts or change those node permissions.

| Node | Requested game value |
| --- | --- |
| `/sys/module/mtk_fpsgo/parameters/perfmgr_enable` | `0` |
| `/sys/module/perfmgr/parameters/perfmgr_enable` | `0` |
| `/sys/module/perfmgr_policy/parameters/perfmgr_enable` | `0` |
| `/sys/module/perfmgr_mtk/parameters/perfmgr_enable` | `0` |
| `/sys/module/migt/parameters/glk_fbreak_enable` | `0` |
| `/sys/module/migt/parameters/glk_disable` | `1` |
| `/proc/game_opt/disable_cpufreq_limit` | `1` |

Vendor services may still overwrite settings. The daemon has a throttled governor check that can emit `VENDOR_CLOBBER` with detected vendor daemons. It diagnoses an observed mismatch; it does not prove a permanent lock against every vendor writer.

## Restoration

Session exit and graceful shutdown release supported game controls, restore ceilings and thermal state where tracked, and return profile-specific settings. Forced termination can interrupt that sequence. Preserve diagnostics before restarting when investigating an incomplete restoration.

## Order and error handling inside a profile

Performance first requests online cores and the selected governor, then enables CPU boost. It selects MediaTek or Snapdragon helpers when that vendor is detected, requests GPU performance, and attempts touch, general, scheduler, and memory settings. With a PID it also requests game affinity and process priority. Fast calls this performance helper; its different FAS margin comes from tuning, not a separate all-purpose frequency algorithm.

Error policy varies even inside one profile. CPU boost and GPU mode calls use `?` and can return early. Vendor helper results are discarded. `warn_on_err` logs general/scheduler/memory/touch failures and continues. The DnD argument in these profile helpers is unused; the daemon session path separately owns DnD. An `Ok(())` result therefore describes completion according to this error policy, not transactional success of every write.

The GPU-only helper is small enough to show in full:

```rust
pub fn apply_gpu_boost() -> Result<()> {
    debug!(target: "auriya::profile", "Applying GPU BOOST (GPU only, CPU untouched)");
    gpu::set_performance_mode()?;
    Ok(())
}
```

CPU boost also requests balanced GPU mode. It does not promise to preserve a previous GPU performance setting. Profile names should be interpreted through these helpers and the [FAS application guards](/internals/profile-scheduler/#thermal-reduction-and-applying-the-action).

## CPU topology and ceiling behavior

`CoreLayout::detect` checks cpufreq directories for cores 0 through 15, classifies them into little/big/prime, and reads available frequencies. If no directories are found it uses a fallback 0-through-7 core list; if classification cannot separate useful groups, another split fallback is used. These are recovery assumptions, not detected hardware specifications.

| Ceiling | Implementation |
| --- | --- |
| Low | Keep cores online; write little/big maximums from explicit kHz overrides or the middle available frequency; prime cores use the big value |
| Balance | Keep cores online; restore maximums to hardware maximum and minimums to hardware minimum |
| High | Keep cores online; raise each `scaling_min_freq` to that core's discovered hardware maximum |

The controller restores previous controlled nodes before changing level and skips a repeated level. It records successful writes, but restoration uses hardware min/max values rather than a complete snapshot of every prior vendor cap. Startup also removes legacy ceiling mount bindings and resets old read-only frequency nodes. The current ceiling path writes sysfs directly; it does not install new bind mounts.

Frequency units matter: ceiling values and CPU frequency telemetry use kHz; GPU telemetry is normalized to MHz. Read the adapter before copying a raw vendor value into a configuration field. Thermal/firmware limits can still constrain actual clocks after a successful request.

## GPU adapter behavior

`platform/gpu/mod.rs` dispatches to Adreno, Mali, Xclipse, or generic devfreq handling. On Adreno, Performance reads available frequencies, requests the highest maximum and a middle-frequency minimum, sets `max_pwrlevel=0`, and requests an idle timer of 200. It leaves dynamic scaling in use. Balance requests the lowest available minimum, highest maximum, the `msm-adreno-tz` governor, full power-level range, clock/bus forcing off, bus splitting on, and an idle timer of 80.

Adreno Powersave selects a middle maximum power-level index rather than one universal MHz value, unlocks its low end, and requests an idle timer of 40. In KGSL numbering, index 0 is the highest power/frequency level, so numeric index order differs from a frequency table sorted in Hz.

Mali Performance requests OPP index 0 on a supported gpufreqv2 node, `always_on` policy when available, and devfreq performance controls. Balance/Powersave release the fixed OPP with -1, request `coarse_demand`, and use balanced devfreq controls. Xclipse and unknown vendors use their own devfreq/sysfs paths; the Xclipse Powersave dispatch currently uses its balanced helper. Most optional writes are best effort, with selected failures such as the Adreno floor write propagated.

GPU telemetry discovery and controllability detection are separate. A readable clock node does not imply a writable minimum/maximum, and a source-defined label such as `sgpu` does not mean every driver-specific control exists. Inspect the hardware dump before interpreting a boost as a particular MHz request.

## General, scheduler, and memory operations

`common/init.rs` applies the following values only when its corresponding node exists. Most individual write errors are discarded:

| Group | Requested values |
| --- | --- |
| Block queues | `iostats=0`, `add_random=0`, `read_ahead_kb=32`, `nr_requests=32` |
| TCP | First available of `bbr3`, `bbr2`, `bbrplus`, `bbr`, `westwood`, `cubic`; supported low-latency/ECN/Fast Open/SACK flags; timestamps 0 |
| VM | `stat_interval=15`, `page-cluster=0` |
| Scheduler sysctls | Available performance/statistics/autogroup/migration/granularity nodes with source-defined values |
| Vendor toggles | Supported opchain, cpufreq bouncing, task scheduling information, Oplus sched-assist, and OEM battery-saver toggles |

These settings are global to their kernel subsystem. They are not per-socket network QoS and do not establish lower game ping. The general helper leaves thermal-zone policies untouched. Returning to Balance is not a full snapshot restore of every general setting.

`common/sched.rs` uses top-app schedtune values and supported debug scheduler features. Performance requests `prefer_idle=1`, `boost=1`, `NEXT_BUDDY`, and `NO_TTWU_QUEUE`; Balance requests `prefer_idle=0`, `boost=1`, `NEXT_BUDDY`, and `TTWU_QUEUE`. Additional game-library masks and split-lock settings are conditional on node existence.

Memory helpers read RAM size and apply legacy lowmemorykiller tuning only up to 8192 MiB. Above that, the gaming/balanced memory helper returns before its swappiness/cache-pressure operations. Where applied, gaming requests swappiness 10 and cache pressure 80; Balance requests 60 and 100. Powersave separately requests swappiness 60. The legacy LMK page calculation assumes 4 KiB pages, so its formula should not be presented as device-calibrated on every page size or modern LMKD implementation.

## WALT calculation and application

`vendor/walt.rs` considers WALT supported when `/proc/sys/walt` is a directory. Cluster detection groups cores with equal `cpu_capacity` across cores 0 through 31. If capacity reads produce no groups, it uses a fixed three-cluster fallback. It captures available stock WALT values before first application and can restore that in-memory backup when disabled.

`WaltCalculator::calculate_tuning` sorts clusters by capacity, then selects single-, dual-, or multi-cluster tuning. Performance dual-cluster upmigration is `clamp(round(capacity_ratio * 50 + 45), 60, 75)`. For three or more clusters, it uses:

```rust
let up1 = ((r01 * 60.0 + 45.0).round() as u32).clamp(60, 75);
let up2 = ((r12 * 50.0 + 40.0).round() as u32).clamp(75, 85);
```

`r01` and `r12` are adjacent capacity ratios. Downmigration is 15 lower, saturating at zero. The performance co-location mask includes cores outside the smallest-capacity cluster, with IDs below 32. More than three groups still use the first three capacities for these two migration thresholds.

| Mode with multiple clusters | Upmigration | Window policy | Running-average window |
| --- | --- | --- | --- |
| Performance | Capacity-derived thresholds | 1 | 10,000,000 ns |
| Balance | 80 for dual; 80 and 90 for multi | 2 | 20,000,000 ns |
| Powersave | 90 for dual; 90 and 95 for multi | 0 | 20,000,000 ns |

Single-cluster and missing-cluster cases use their own constants in `src/core/scaling/walt.rs`. The code also exposes EMA/headroom/load helpers, but their presence does not mean the applied migration thresholds continuously follow measured per-cluster utilization. `auto_tune=false` reuses existing calculated tuning when available; a first application still needs a calculated value.

The adapter writes migration pairs in an order that attempts to preserve `upmigrate >= downmigrate`, then group thresholds, window policy, running-average window, and co-location mask. Missing files are treated as no-ops and some errors only log warnings. The status card combines runtime flags and available node values; inspect actual support with `auriyactl walt status`.

## Vendor thermal presets

`thermal/sconfig.rs` uses `/sys/class/thermal/thermal_message/sconfig`. Preset mappings are `class0=11`, `extreme=2`, `dynamic=10`, `incalls=8`, and `thermal20=20`. These labels map vendor integers; they are not temperature limits in Celsius.

The stock value is captured before an override and persisted in `thermal_default` beside the TOML files so daemon restarts can restore it. A configured `thermal.default` can override the restore value. Writing temporarily requests mode `0666`, then a drop guard attempts mode `0444` on every exit. Missing `sconfig` logs a warning and returns success without applying a value.

VendorLock restores only values it successfully saved and removes a saved value while attempting restore. A failed restore is logged; it is not a guarantee of a later retry. Ceiling restoration, WALT stock restoration, display preference restoration, and thermal restoration each have different snapshots and error policies. Rebooting returns control to the ROM's own startup policy; it does not retroactively prove the previous cleanup succeeded.
