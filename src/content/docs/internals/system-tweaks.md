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
