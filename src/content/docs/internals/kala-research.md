---
title: "Kala"
description: "Auriya's integration with the Kala frame probe and its diagnostic limits."
---

[Kala](https://github.com/pavelc4/kala) supplies frame timing through the `kala-ebpf` Git dependency. Auriya wraps its `FrameProbe` in `src/core/ebpf/stream.rs` and feeds received durations to FPS monitoring and FAS.

## Auriya integration

`EbpfFrameStream::new` creates a probe, clamps the configured poll deadline to 1 through 500 ms, and starts the `auriya-ebpf` thread. It uses a command channel for attach/detach and a Tokio broadcast channel with capacity 4096 for frame durations.

When no PID is attached, the worker waits for a command. With attachments, it drains commands and calls `recv_with_deadline`. Each subscriber receives duration events independently. Attach/detach requests wait for a worker reply with a one-second timeout.

The daemon's pipeline chooses target PIDs and synchronizes attachments. The first successful frame and selected attached symbol are logged. Before detaching, the worker can read kernel counters for submitted events, ring drops, and argument-read failures.

## What the measurement represents

Kala probes the Android graphics submission path. Received frame durations are timing inputs to Auriya's calculations. They are not a guarantee that each event corresponds to a distinct frame physically scanned out by the panel. Filtering, buffering, display-rate clamping, and source fallback affect reported FPS.

The dependency's symbol discovery, kernel record layout, and internal buffer sizes belong to the pinned Kala revision. Check that revision in `Cargo.lock` when investigating those details. Auriya's wrapper does not establish a universal probe latency or a loss-free stream.

## Failure and exclusions

Initialization failure leaves the daemon running without FAS. FPS monitoring may still use SurfaceFlinger or sysfs. A successfully initialized probe can also fail to attach to a specific PID or receive no frames. Use `auriyactl doctor`, `auriyactl info`, and the daemon logs to distinguish those cases.

Packages matched by [blacklist configuration](/reference/blacklist/) are excluded from attachment. Removing instrumentation can help investigate an app that objects to probes, but it does not guarantee compatibility with its integrity checks.
