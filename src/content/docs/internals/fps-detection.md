---
title: "FPS detection"
description: "FPS source priority, freshness limits, and the difference between monitoring and FAS."
---

## Source priority

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="FPS source priority">
  <img class="diagram-light" src="/diagrams/fps-en-light.svg" width="747" height="1359" alt="Try fresh Kala intervals, then fresh SurfaceFlinger callback, then sysfs. A successful value is clamped to the display limit; missing sources return no reading." />
  <img class="diagram-dark" src="/diagrams/fps-en-dark.svg" width="747" height="1359" alt="Try fresh Kala intervals, then fresh SurfaceFlinger callback, then sysfs. A successful value is clamped to the display limit; missing sources return no reading." />
  <figcaption>Each fallback has its own freshness and meaning. <a href="/diagrams/fps-en-light.svg">Open full diagram</a>. <a href="/diagrams/fps-en.mmd">Mermaid source</a>.</figcaption>
</figure>

`FpsMeter::read` in `src/core/fps/meter.rs` tries eBPF first, then a SurfaceFlinger FPS listener, then sysfs. `FpsSource` records `Ebpf`, `SurfaceFlinger`, or `Sysfs`. `STATUS` exposes the source as text.

| Source | Freshness and filtering |
| --- | --- |
| Kala eBPF | Keeps 30 frame durations; accepts durations from 3 ms inclusive to below 500 ms; expires after 750 ms without new frames |
| SurfaceFlinger | Accepts callback FPS from 0.1 through 500; cached value expires after one second |
| Sysfs | Normal reader caches for 150 ms; `read_fresh` reads directly; parser accepts 0 through 500 |

The meter computes eBPF FPS from mean frame duration and clamps to a known display limit. It drains its broadcast receiver without awaiting new events. Sysfs reading is synchronous file I/O, so the meter should not be described as never blocking.

### How eBPF becomes an FPS number

`drain_ebpf` repeatedly calls `try_recv`, adds accepted durations to the front of a deque, then retains the newest 30. Receiving at least one accepted duration updates the freshness timestamp. A `Lagged` error logs lost broadcast entries and continues; a closed channel removes that receiver. The meter uses an arithmetic mean of durations, despite the older source comment calling the window an EMA.

These statements in `sample_ebpf_fps` perform the conversion:

```rust
let total: Duration = self.frametimes.iter().sum();
let avg_secs = total.as_secs_f64() / self.frametimes.len() as f64;
```

The raw rate is `1 / avg_secs`, equivalently `count / sum(duration_seconds)`. It is not the average of each duration's reciprocal. For illustrative intervals of 10 ms and 30 ms, the result is `2 / 0.040 = 50`, while averaging 100 and 33.33 would give about 66.67. Only the first calculation matches this meter.

The rate must be between 0.1 and 500 before display clamping. If it is within 0.75 FPS of the display value, the result snaps to that value; otherwise it is capped at that value. The display query can represent a user preference or maximum supported mode, as described in [Binder display handling](/internals/binder-ipc/#display-modes-refresh-requests-and-fps). Clamping does not prove that every submitted buffer was presented.

Kala's tracker emits intervals for a selected buffer value. Alternating graphics buffers can produce a buffer reuse interval spanning several submissions. The [worked buffer example](/internals/kala-research/#worked-example-with-alternating-buffers) explains why taking the reciprocal may undercount a combined submission stream.

### SurfaceFlinger fallback

The daemon registers an `IFpsListener` and gives its watch receiver to the meter. When the receiver has changed, the meter copies the newest value and timestamps that consumption. It reuses the value for up to one second. A watch channel retains the latest state, so it does not preserve an event for every frame or every callback.

The listener is registered with task ID `-1`. Its global/task interpretation is platform-dependent, and the callback supplies an aggregate rate rather than a distribution of individual frame times. It cannot reconstruct 1% lows from that single number. Missing service, rejected registration, or expired data makes the meter try sysfs.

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

Examples accepted by `parse_sysfs_fps` include `60.0`, `fps:117.7 duration:1000000`, `FPS=90`, and `fps: 120`. These are parser examples, not readings from a phone. Empty text, negative values, and values above 500 are rejected.

Detection checks existence, readability, and nonempty content, but does not require a successful FPS parse before selecting a path. A selected vendor node can therefore still fail later. If a read succeeds but parsing fails, `read_fresh_at` can reuse the previous rate without a separate age limit. A failed file read instead returns no reading. Fresh means a file read was attempted; it does not guarantee the driver's number was updated.

## Tick and stats sampling

The daemon caches one `FpsMeter` result per tick. FAS fallback, diagnostics, and published state reuse that sample. A stats stream separately requests fresh sysfs readings at the client interval. The stats path prefers measured FAS history when available and otherwise uses its fallback sources.

FAS construction requires the eBPF stream to initialize. A SurfaceFlinger or sysfs FPS value can appear while no FAS controller is running. Fallback stats with `frames = 1` repeat the same FPS in the average and low fields; they do not measure percentiles. See [telemetry](/reference/stats-api/).

Use `auriyactl status`, `auriyactl get-fps`, and `auriyactl doctor` to inspect availability. See [Kala](/internals/kala-research/) for the frame-event integration.

## Separate monitoring from control and recording

There are three different windows in the system: the meter's 30-duration rate estimate, the FAS controller's histories, and the app's recorded telemetry samples. They answer different questions and can update at different cadences. A 200 ms IPC stream interval changes the sampling cadence of the client; it does not change the game's render target or ask Kala to sample only every 200 ms.

When an existing FAS controller receives no new eBPF duration, it can convert a fallback FPS to one interval using `Duration::from_secs_f64(1.0 / fps)` and push that value into its buffer. This keeps control responsive to fallback information, but the value is an aggregate-derived interval. Its presence does not recreate the original frame distribution.

FAS telemetry drains eBPF separately from advancing the governor. `fps_stats_windowed` checks eBPF freshness and collects up to 180 durations covering a window clamped between 250 and 1000 ms, with at least four available durations before stopping early. The default window is 500 ms. An explicitly synthesized stall belongs only to control history, while an interval derived from a fallback rate is pushed through the ordinary buffer path. A short source handover can therefore include aggregate-derived history.

| Symptom | Investigation |
| --- | --- |
| FPS appears outside a configured game | Monitoring and compositor/sysfs fallback have a broader scope than game FAS |
| Stable repeated FPS with `frames = 1` | This is a fallback rate representation, not measured percentile history |
| FPS drops when eBPF becomes active | Compare Kala's selected symbol and buffer recurrence with the former source |
| Missing FPS after a pause | Check the 750 ms eBPF limit, one-second SurfaceFlinger limit, and sysfs availability |
| A fast stream repeats values | Source caches, callback cadence, driver cadence, or the game's pacing may dominate |
| An app recording disagrees with an in-game counter | Compare source, aggregation window, buffer semantics, and recording sample cadence |

Relevant implementation: [`meter.rs`](https://github.com/pavelc4/auriya/blob/941a546af9e2383993fee3ef8066e2c889d5be6a/src/core/fps/meter.rs), [`sysfs.rs`](https://github.com/pavelc4/auriya/blob/941a546af9e2383993fee3ef8066e2c889d5be6a/src/core/fps/sysfs.rs), `src/core/fas/controller.rs`, and `src/daemon/context/telemetry.rs`.
