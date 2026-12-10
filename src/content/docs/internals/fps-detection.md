---
title: "FPS detection"
description: "FPS source priority, freshness limits, and the difference between monitoring and FAS."
---

## Source priority

`FpsMeter::read` in `src/core/fps/meter.rs` tries eBPF first, then a SurfaceFlinger FPS listener, then sysfs. `FpsSource` records `Ebpf`, `SurfaceFlinger`, or `Sysfs`. `STATUS` exposes the source as text.

| Source | Freshness and filtering |
| --- | --- |
| Kala eBPF | Keeps 30 frame durations; accepts durations from 3 ms inclusive to below 500 ms; expires after 750 ms without new frames |
| SurfaceFlinger | Accepts callback FPS from 0.1 through 500; cached value expires after one second |
| Sysfs | Normal reader caches for 150 ms; `read_fresh` reads directly; parser accepts 0 through 500 |

The meter computes eBPF FPS from mean frame duration and clamps to a known display limit. It drains its broadcast receiver without awaiting new events. Sysfs reading is synchronous file I/O, so the meter should not be described as never blocking.

## Sysfs nodes

`SysfsFpsReader::detect_sysfs` in `src/core/fps/sysfs.rs` selects the first existing, readable, nonempty node in this order:

```text
/sys/class/drm/sde-crtc-0/measured_fps
/sys/class/drm/card0/sde-crtc-0/measured_fps
/sys/class/drm/card0/sde_crtc_fps
/sys/class/drm/card0/fbc/fps
/sys/class/graphics/fb0/measured_fps
/sys/class/graphics/fb0/fps
/sys/kernel/debug/mali/fps
/sys/class/misc/mali0/device/fps
```

The parser accepts a raw number and supported vendor `fps:` / `fps=` forms. An unparseable read can reuse a prior cached value. Node availability and its meaning depend on the display driver; a sysfs value is not necessarily a per-game frame distribution.

## Tick and stats sampling

The daemon caches one `FpsMeter` result per tick. FAS fallback, diagnostics, and published state reuse that sample. A stats stream separately requests fresh sysfs readings at the client interval. The stats path prefers measured FAS history when available and otherwise uses its fallback sources.

FAS construction requires the eBPF stream to initialize. A SurfaceFlinger or sysfs FPS value can appear while no FAS controller is running. Fallback stats with `frames = 1` repeat the same FPS in the average and low fields; they do not measure percentiles. See [telemetry](/reference/stats-api/).

Use `auriyactl status`, `auriyactl get-fps`, and `auriyactl doctor` to inspect availability. See [Kala](/internals/kala-research/) for the frame-event integration.
