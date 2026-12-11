---
title: "Native Binder IPC"
description: "Android service adapters, callbacks, ordered actions, and compatibility limits."
---

The daemon uses `rsbinder` to look up Android system services, serialize requests into Parcels, and receive callbacks through native Binder objects. This channel connects Auriya to Android's framework and Stable AIDL HALs. App and CLI commands use the separate [Unix socket protocol](/internals/ipc-protocol/).

The implementation references on this page use [Auriya `941a546`](https://github.com/pavelc4/auriya/tree/941a546af9e2383993fee3ef8066e2c889d5be6a/src/platform/binder). The installed boot service starts the native daemon. It does not start a separate Java companion; optional legacy status-file support in the source has a different lifecycle.

## Callback to policy and device action

<figure class="architecture-diagram sequence-diagram" tabindex="0" role="region" aria-label="Binder callback and actuator sequence, scroll to read all participants">
  <img class="diagram-light" src="/diagrams/binder-en-light.svg" width="846" height="1260" alt="Auriya registers a retained observer Binder object with Android. Android calls it with PID and UID; a bounded event channel reaches the engine, which resolves identity, evaluates policy, and enqueues actions for a separate FIFO worker and service transaction." />
  <img class="diagram-dark" src="/diagrams/binder-en-dark.svg" width="846" height="1260" alt="Auriya registers a retained observer Binder object with Android. Android calls it with PID and UID; a bounded event channel reaches the engine, which resolves identity, evaluates policy, and enqueues actions for a separate FIFO worker and service transaction." />
  <figcaption>Inbound callbacks and outbound service requests have different owners. <a href="/diagrams/binder-en-light.svg">Open full diagram</a>. <a href="/diagrams/binder-en.mmd">Mermaid source</a>.</figcaption>
</figure>

The registration Parcel carries a Binder object reference so Android can address the callback. A foreground callback carries PID, UID, and a boolean; the native callback does not supply the package string. `ProcessEvent` crosses an in-process channel, while `ActuatorCmd` crosses a separate worker queue. Neither is a JSON message on the app socket. The result of an actuator transaction is not pushed to the manager as a per-command completion event.

## Initialization and service lookup

`ensure_initialized` in `src/platform/binder/mod.rs` initializes `rsbinder::ProcessState` on Android. Ordinary outbound calls need this process state. Services that call back into Auriya also need the inbound Binder thread pool:

```rust
pub fn ensure_thread_pool_started() -> bool {
    if !ensure_initialized() {
        return false;
    }
    #[cfg(target_os = "android")]
    {
        if let Err(e) = rsbinder::ProcessState::try_start_thread_pool() {
            tracing::warn!(
                target: "auriya::binder",
                "Failed to start Binder thread pool: {:?}",
                e
            );
            return false;
        }
    }
    true
}
```

`BinderClient::new()` probes `rsbinder::hub::default()`, which supplies access to the service manager. The result is stored in its `connected` field and the process-wide `BINDER_HEALTHY` atomic. These are cached connection indicators. They do not independently verify every service or every transaction whenever the UI reads a status card.

A service lookup such as `rsbinder::hub::check_service("activity")` returns an optional Binder handle. `as_proxy()` provides the remote transaction interface. Missing service, unavailable proxy, failed serialization, rejected transaction, and invalid reply are separate failure points. Root access does not make a missing service or incompatible Parcel layout usable.

## Outbound Parcels and transaction numbers

An adapter normally calls `proxy.prepare_transact(true)`, writes arguments in the order expected by the interface, and submits a transaction number. A synchronous reply typically starts with an exception code, followed by the return value or Parcelable presence flag. Each adapter implements its own decoding and checks.

For example, the DnD adapter serializes `setInterruptionFilter(String pkg, int filter, boolean fromUser)` as follows. These statements are from `actuators/dnd.rs`; the trailing argument comment is omitted:

```rust
let mut data = proxy.prepare_transact(true)?;
data.write(&"com.android.shell".to_string())?;
data.write(&(mode as i32))?;
data.write(&true)?;
```

It submits transaction 94 only when `ro.build.version.sdk >= 37`. On other SDK levels, the adapter deliberately returns an error from the direct Binder path because that transaction number is not pinned there. The public `apply_dnd` function then runs the shell fallback. Transaction numbers in this implementation are service-specific constants, not a portable public API across all Android versions.

The same descriptor string can survive an interface change. A matching descriptor therefore verifies the interface name, while successful decoding and a device readback provide stronger evidence about a particular operation.

## Registering the process observer

`ProcessObserver::register_with_shutdown` starts the thread pool and tries to register an `IProcessObserver` with the `activity` service. If initialization itself fails, it returns an error. If native registration is unavailable after initialization, it starts the fallback observer described below.

Registration follows this path:

1. Read `ro.build.version.sdk`, defaulting to 34 if the property is unavailable or unparseable.
2. Construct a `ProcessObserverStub` containing the Tokio event sender and the SDK-dependent callback layout.
3. Wrap it in `rsbinder::Binder::new(stub)` and obtain its `SIBinder` reference.
4. Write that Binder reference to an outgoing Parcel, then submit `IActivityManager.registerProcessObserver` transaction 13.
5. Reject serialization/transaction errors or a present reply with a nonzero exception code. The current implementation accepts an absent reply.
6. Store a strong reference in `REGISTERED_PROCESS_OBSERVER`, a process-wide `OnceLock`.

The outgoing payload contains a Binder object reference, which gives `system_server` a destination for callbacks. It does not contain a socket address or a serialized copy of the Rust struct. The retained strong reference keeps the callback object alive for incoming dispatch.

### Callback dispatch and event layout

`ProcessObserverStub` implements `rsbinder::Remotable` with descriptor `android.app.IProcessObserver`. Its actual transaction mapping is:

```rust
let (fg_act_code, fg_svc_code, died_code) = if self.has_process_started {
    (2, 3, 4)
} else {
    (1, 2, 3)
};
```

| Callback | SDK below 34 | SDK 34 and later | Payload |
| --- | --- | --- | --- |
| `onProcessStarted` | Not handled as a separate callback | 1, ignored with success | Unused by Auriya |
| `onForegroundActivitiesChanged` | 1 | 2 | PID, UID, foreground boolean |
| `onForegroundServicesChanged` | 2 | 3 | PID, UID, service-type bits |
| `onProcessDied` | 3 | 4 | PID, UID |

The foreground-activity branch reads values in that order and emits a `ProcessEvent` with `pkg: None`. The service callback converts nonzero service-type bits to `foreground: true`, but the main engine does not treat that event type as an ordinary foreground-activity switch. Unknown transaction codes return `UnknownTransaction`, allowing rsbinder's common dispatch to answer protocol operations such as descriptor queries.

Both callbacks and helper methods use `try_send`, so the Binder thread never waits for the daemon's event consumer. The engine creates a 32-event process channel. A full or closed channel can drop an event; native callback registration does not guarantee delivery of every app transition.

### From callback to profile evaluation

The main loop in `src/daemon/engine/loop.rs` receives `ProcessEvent`. On foreground entry it resolves the package using the supplied package, `/proc` process identity, or a foreground query fallback. Work that may block runs through `spawn_blocking`. System processes that should not drive the game profile are filtered out.

The engine stores the resulting package/PID/UID in `SystemStatusCache` and calls `daemon.tick()`. A foreground-loss callback only triggers foreground replacement resolution when its PID matches the previously tracked PID. A process-death event triggers an immediate tick when it matches that PID. [Game detection](/internals/game-detection/) explains how that identity becomes a whitelist match and tracked session.

## Registration fallback and recovery

When native observer registration fails, the fallback task waits 1500 ms between foreground queries. Each query runs in `spawn_blocking` and uses `query_current_foreground`. It emits an event only when the package hash changes or a known PID changes. The fallback event carries `pkg: Some(package)`, UID 0, and PID 0 when a PID could not be resolved.

The polling task observes a shutdown `watch` receiver. This fallback belongs to foreground observation; it does not turn thermal, display, or FPS callbacks into successful registrations. The rest of the daemon also retains its periodic ticks, so the system cannot be described as universally free of polling.

The engine watches service death for `activity` and `SurfaceFlingerAIDL`. A death recipient signals a Tokio `Notify`; the engine waits 500 ms, then offloads observer/FPS listener registration and renewed death watches to `spawn_blocking`. It emits `BINDER_SERVER_DIED` and evaluates the pipeline again. Re-registration is an attempted recovery path, with errors and process-wide callback storage still subject to the implementation's behavior.

`verify_service_descriptors` checks framework services and the power, thermal, and memtrack HAL names. Its result distinguishes unavailable service, failed descriptor read, and descriptor mismatch. Startup checks emit `BINDER_TX_MISMATCH` for an available mismatching interface. Matching names do not validate every hardcoded transaction or Parcelable offset.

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

These paths are relative to `src/platform/binder/`. Stable AIDL HAL services are looked up by names such as `android.hardware.thermal.IThermal/default`, while framework adapters use names such as `notification` or `display`. Availability depends on the ROM and HAL generation. Each adapter defines its own fallback; there is no shared mechanism that can make every unsupported operation work.

### Foreground task and screen state

`BinderClient::get_foreground_task` calls `activity_task` transaction 30. It rejects a reply smaller than `0x28` bytes, checks the exception and presence values, reads bounds at offset `0x08`, then attempts a ComponentName at offset `0x24`. It extracts the package and separately resolves a PID through procfs. This is manual decoding with platform layout assumptions.

The floating-window heuristic reports true if left/top exceeds 20 pixels, or if nonzero bounds have a smaller dimension below 700 or larger dimension below 1400. These thresholds are a heuristic and can classify unusual display sizes incorrectly. They are not an authoritative Android windowing-mode enum.

`is_screen_interactive` first probes DRM DPMS and backlight brightness. An off/standby/suspend primary panel or brightness zero indicates sleep. If no usable node exists, the implementation defaults to awake, including when the power service is unavailable. This method's name therefore does not mean it always queries `IPowerManager.isInteractive`.

### Display modes, refresh requests, and FPS

The display adapter calls `getDisplayInfo` transaction 1 and scans the Parcel in four-byte steps for plausible width/height/FPS/vsync tuples. It falls back to SurfaceFlinger mode queries if no modes are found. These scanned IDs are locally assigned; the scan is a compatibility heuristic rather than full Parcelable decoding.

`IDisplayManagerCallback` registration uses transaction 4; callback transaction 1 reports display ID and event. Events for display 0 invalidate the refresh cache and update a Tokio watch channel. The event loop then invalidates power state and ticks.

Refresh-rate application tries DisplayManager transaction 45, then synchronizes `peak_refresh_rate` and `min_refresh_rate` through Android settings commands. On the first override it captures the previous settings values. A request of zero clears the preferred mode and restores the captured values, deleting a key if it was previously absent. Binder errors from `set_binder_display_mode` are ignored at that call site, and the function caches the requested rate. A successful return alone is not a hardware readback.

The refresh query uses transaction 47 for the user-preferred mode. In automatic mode it can use the maximum supported rate, falling back to 60 Hz on Android when needed. The 500 ms cached value can therefore represent a preference or limit, not the panel's instantaneous scanout rate.

`SurfaceFlingerFpsHandle` registers `IFpsListener` through transactions 44/45 for add/remove. Auriya uses task ID `-1`, whose global/all-task interpretation depends on service support. Callback transaction 1 carries an FPS float. The stub accepts finite values between 0.1 and 500, timestamps them, and updates a watch channel. Dropping the handle attempts listener removal. See [FPS detection](/internals/fps-detection/) for freshness and source priority.

### DnD and other device actions

`DndMode::All` is filter 1; `Priority` is filter 2. After a direct Binder failure, `apply_dnd` executes both `cmd notification set_dnd` and `settings put global zen_mode`. It logs nonzero command results but still returns `Ok(())` from that fallback path. Confirm actual notification policy on the device when diagnosing a discrepancy.

Wi-Fi uses a retained Binder token for lock ownership. PowerHAL provides supported modes/boosts and ADPF hint sessions. ThermalHAL can supply temperature data and push severity updates; sysfs remains another thermal input. Memtrack returns per-process GPU accounting when supported. GameManager, touch, status bar, rotation, vibration, toast, and broadcast operations each have separate permission, version, and vendor constraints. Adapter presence in the source does not imply an active feature on every device.

## Ordered actuator execution

The pipeline enqueues slow device operations through `ActuatorWorker` in `src/daemon/pipeline/actuator.rs`. A dedicated `auriya-actuator` thread executes accepted commands in FIFO order. This separates blocking Binder calls and shell fallback processes from Tokio request handling.

Its enqueue method is:

```rust
pub fn send(&self, cmd: ActuatorCmd) {
    if let Err(e) = self.tx.try_send(cmd) {
        tracing::warn!(
            target: "auriya::daemon",
            "Actuator queue saturated or closed, dropping command: {:?}",
            e
        );
    }
}
```

The queue holds 64 commands. Saturation or closure drops a new command, and `send` has no acknowledgement return value. Some pipeline caches record the requested state when they enqueue it. FIFO describes the order of accepted work, while successful application needs an adapter result or device readback. DnD and refresh errors returned by their adapters produce `APPLY_ERR`; several other actuator results are intentionally discarded by the worker.

## Diagnose compatibility

Use `auriyactl binder probe`, `binder display`, `binder thermal`, and `binder memtrack` for available readbacks. `auriyactl doctor` checks service availability, while `doctor --hw-dump` collects a broader device report. Inspect `BINDER_TX_MISMATCH`, `BINDER_SERVER_DIED`, and `APPLY_ERR` diagnostics when a request fails.

No latency, memory, battery, or network improvement follows solely from the use of Binder. Verify the specific operation on the device and compare measured behavior when assessing performance.

When adding an adapter, verify the service descriptor, SDK-specific transaction, argument order, reply layout, and restore path against the target platform. Keep blocking work out of callbacks, retain callback/token lifetimes explicitly, and define what a missing service or rejected operation returns. Host mocks can validate dispatch logic and parsing helpers; they do not exercise the Android Binder driver or a vendor service.
