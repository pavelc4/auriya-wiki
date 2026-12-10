---
title: "Native Binder IPC"
description: "Android service adapters, callbacks, ordered actions, and compatibility limits."
---

## Binder integration

The Rust daemon uses `rsbinder` to connect to Android's service manager. `src/platform/binder/client.rs` exposes connection state and foreground task queries. `observer.rs` receives process callbacks. `actuators/` contains service-specific adapters.

The installed system uses a native daemon and a manager app. Legacy status-file support remains in parts of the source, but the boot service does not launch a separate Java companion.

## Service adapters

| Adapter | Role |
| --- | --- |
| `observer.rs` | Foreground activity and process lifecycle callbacks |
| `actuators/display.rs` and `surfaceflinger.rs` | Display modes, refresh-rate requests, display events, and FPS listener |
| `actuators/dnd.rs` | Notification interruption filter |
| `actuators/power.rs` and `power_hal.rs` | Battery saver, power modes, boosts, and hint sessions |
| `actuators/thermal_hal.rs` | Stable AIDL thermal readings and callbacks |
| `actuators/memtrack.rs` | Available per-process GPU memory |
| `actuators/game.rs` | GameManager mode and resolution-scale requests |
| `actuators/wifi.rs` | Low-latency Wi-Fi lock |
| `actuators/window.rs` | Rotation and animation-scale operations |
| `actuators/statusbar.rs`, `touch.rs`, `vibrator.rs` | Supported status-bar, touch, and vibration controls |
| `actuators/toast.rs` and `broadcast.rs` | Toasts and app notifications through intents |

These paths are relative to `src/platform/binder/`. Service availability varies by ROM. Some adapters include shell or sysfs fallbacks, so a Binder-facing operation does not imply that every path stays inside Binder.

## Events and worker threads

The main event loop consumes process callbacks and display/thermal notifications. Package resolution can run in `spawn_blocking`. Death notifications for activity and SurfaceFlinger services schedule re-registration work. Descriptor diagnostics can report an interface mismatch.

`ActuatorWorker` in `src/daemon/pipeline/actuator.rs` runs accepted commands in FIFO order on a dedicated OS thread. Its 64-command queue uses `try_send`, warning and dropping new commands if full or closed. This keeps the enqueue operation nonblocking but does not guarantee delivery or successful application.

Power-state observation also uses DRM/backlight sysfs probes in `client.rs`. Missing readings can take a source-defined fallback. The stats `BinderCard` includes cached and fixed fields; see [telemetry limits](/reference/stats-api/#sampling-and-status-limits).

## Diagnose compatibility

Use `auriyactl binder probe`, `binder display`, `binder thermal`, and `binder memtrack` for available readbacks. `auriyactl doctor` checks service availability, while `doctor --hw-dump` collects a broader device report. Inspect `BINDER_TX_MISMATCH`, `BINDER_SERVER_DIED`, and `APPLY_ERR` diagnostics when a request fails.

No latency, memory, battery, or network improvement follows solely from the use of Binder. Verify the specific operation on the device and compare measured behavior when assessing performance.
