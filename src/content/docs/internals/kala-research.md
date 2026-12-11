---
title: "Kala"
description: "Kala's kernel probe, symbol resolution, buffer tracker, Rust API, Auriya integration, and measurement limits."
---

[Kala](https://github.com/pavelc4/kala) observes calls into Android's graphics buffer submission path. An eBPF uprobe records a timestamp and a buffer argument, then a Rust tracker converts those records into intervals. Auriya consumes these intervals for FPS monitoring and Frame Aware Scheduling (FAS).

This page follows `kala-ebpf` 0.3.0 at revision [`7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40`](https://github.com/pavelc4/kala/tree/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40), the revision pinned in Auriya's `Cargo.lock`. The probe measures activity at the producer's submission function. Establishing presentation time, missed display deadlines, or what the panel showed requires presentation evidence such as Android FrameTimeline in Perfetto.

## Execution path and ownership

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Kala frame path, scroll to follow all branches">
  <img class="diagram-light" src="/diagrams/kala-en-light.svg" width="537" height="1896" alt="Policy attaches eligible PIDs through the Kala worker. A libgui entry uprobe writes timestamp and buffer identity into a BPF ring; a userspace tracker returns PID and duration. Auriya broadcasts duration alone to independent FPS and FAS consumers, then selects profile actions or assembles statistics." />
  <img class="diagram-dark" src="/diagrams/kala-en-dark.svg" width="537" height="1896" alt="Policy attaches eligible PIDs through the Kala worker. A libgui entry uprobe writes timestamp and buffer identity into a BPF ring; a userspace tracker returns PID and duration. Auriya broadcasts duration alone to independent FPS and FAS consumers, then selects profile actions or assembles statistics." />
  <figcaption>Kernel records, userspace intervals, and control decisions are separate representations. <a href="/diagrams/kala-en-light.svg">Open full diagram</a>. <a href="/diagrams/kala-en.mmd">Mermaid source</a>.</figcaption>
</figure>

```text
App calls a Surface queue-buffer entry point in libgui.so
  -> per-PID uprobe: timestamp + argument 1
  -> per-PID BPF ring buffer: FrameRecord
  -> mio readiness + FrameTracker
  -> selected buffer's submission interval: (PID, Duration)
  -> Auriya's auriya-ebpf worker
  -> broadcast<Duration>
  -> FpsMeter and FAS FrameSource
```

Kala has two build targets. `ebpf/src/main.rs` is a `no_std` BPF program executed by the kernel. `kala/src/` is the userspace library that loads the object, attaches probes, owns file descriptors, and reads events. Auriya links the library into its daemon. There is no separate Kala service to install or keep running.

Each attached PID owns a fresh Aya `Ebpf` instance, one ring reader, counters, and a tracker. PID identity comes from this ownership and the poll token, so the kernel record itself does not carry a PID. `FrameProbe` combines these per-PID sources behind one polling API.

## Construction, loading, and attachment

`FrameProbe::new()` creates `mio::Poll`, an event collection with capacity 1024, the target map, and a pending-PID queue. It does not load the BPF object or test kernel attachment support. A successful constructor therefore says only that userspace polling setup succeeded.

`attach(pid)` performs the remaining work:

1. Reject a nonpositive PID. Reattaching an already tracked PID returns success without creating another probe.
2. Load the embedded `assets/kala-ebpf.bpf.o`. The loader attempts to raise `RLIMIT_MEMLOCK` once and then creates maps from the object.
3. Obtain `kala_frame_probe` and call Aya's `program.load()`, which passes the program through the kernel verifier.
4. Resolve candidate `Surface` functions and attach the first successful candidate with `UProbeScope::OneProcess(target_pid)`.
5. Take ownership of the `RING_BUF` and `PROBE_STATS` maps. Create one persistent ring reader instead of recreating it on each receive.
6. Register the ring file descriptor with the poller using the PID as its token. Insert the tracker only after registration succeeds.

If a step fails, owned intermediate objects are dropped. The failure remains an attachment failure even when `new()` worked. The implementation is in [lib.rs](https://github.com/pavelc4/kala/blob/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40/kala/src/lib.rs), [loader.rs](https://github.com/pavelc4/kala/blob/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40/kala/src/loader.rs), and [uprobe.rs](https://github.com/pavelc4/kala/blob/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40/kala/src/uprobe.rs).

### How the target function is chosen

Android changes C++ overloads and mangled names across releases. Kala reads `/system/lib64/libgui.so` through a read-only mapping and scans both `.dynsym` and `.symtab`. It retains defined function symbols with a nonzero address, classifies matching `android::Surface` methods, orders candidates, and removes duplicate names. The default candidate list is cached with `OnceLock`.

| Candidate order | Reason |
| --- | --- |
| `hook_queueBuffer` with raw window/buffer arguments | Argument 1 has the expected raw buffer ABI |
| Other accepted `hook_queueBuffer` overloads | Same entry-point family, lower confidence |
| `queueBuffer(ANativeWindowBuffer*, ...)` | The implicit `this` is argument 0 and the buffer is argument 1 |
| `queueBuffer` with `sp<GraphicBuffer>` | Supports newer overloads; argument representation differs |
| `queueBufferImpl`, then `queueBufferInternal` | Alternative implementation entry points |
| Other accepted `queueBuffer` overloads | Lower-priority candidates |
| Hardcoded fallback symbols | Appended when not already discovered |

Compiler clone suffixes and deprecated methods are excluded. A discovered symbol's file offset is calculated as `symbol_address - section_address + section_file_offset`. Aya can attach at that offset; otherwise Kala requests attachment by symbol name. A failed attempt moves to the next candidate, and the final error is returned when all candidates fail.

The BPF program always reads argument 1 as a `u64`. It does not dereference a `GraphicBuffer`, an `sp<>`, or pixel memory. For overloads using C++ references, that value can identify an argument object rather than the underlying graphics buffer. Successful attachment alone does not establish that the value is a stable frame identity on every ROM. See [resolver.rs](https://github.com/pavelc4/kala/blob/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40/kala/src/resolver.rs).

## Kernel record and probe implementation

The kernel and userspace share this layout:

```rust
#[repr(C)]
pub struct FrameRecord {
    pub ktime_ns: u64,
    pub buffer: u64,
}
```

The payload is 16 bytes. `ktime_ns` comes from the kernel monotonic clock, and `buffer` is the value of argument 1. The ring allocation is 64 KiB per target. Ring bookkeeping and alignment consume space beyond the payload, so dividing 65536 by 16 overstates event capacity.

The following is the actual `emit` function from [ebpf/src/main.rs](https://github.com/pavelc4/kala/blob/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40/ebpf/src/main.rs), with its introductory comments omitted:

```rust
fn emit(ctx: &ProbeContext) -> Option<()> {
    let Some(buffer) = ctx.arg::<u64>(1) else {
        bump_stat(STAT_ARG_READ_FAILS);
        return None;
    };
    let ktime_ns = unsafe { bpf_ktime_get_ns() };

    let Some(mut slot) = RING_BUF.reserve::<FrameRecord>(0) else {
        bump_stat(STAT_RING_DROPS);
        return None;
    };
    slot.write(FrameRecord { ktime_ns, buffer });
    slot.submit(0);
    bump_stat(STAT_SUBMITTED);
    Some(())
}
```

The helper invocation supplies the timestamp; it does not read an arbitrary userspace pointer. The program attempts to reserve a ring slot and returns if the ring is full. It does not wait for the daemon to catch up. Three `PerCpuArray<u64>` counters record successful submissions, ring reservation failures, and argument-read failures. Userspace sums the per-CPU values when diagnostics request them.

This is an entry probe. It does not capture `queueBuffer`'s return status, acquire/present fences, GPU completion, compositor selection, or panel scanout. Even a recorded call can subsequently fail or produce a buffer that is never displayed.

## Turning records into intervals

`FrameTracker::pump_counted()` reads ring entries until it finds one reportable interval, runs out of entries, or consumes 1024 records in one call. It checks that each entry contains at least `size_of::<FrameRecord>()` bytes before decoding it with an unaligned read. A truncated record is logged and discarded.

The [tracker](https://github.com/pavelc4/kala/blob/7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40/kala/src/tracker.rs) maintains a flat collection of at most 32 distinct buffer values per PID. Each value has its last timestamp, up to 144 intervals, and the sum of those intervals. If the collection is full, a new value replaces the entry with the oldest timestamp and reuses its history allocation.

For an already known buffer, the timing operation is:

```rust
let prev_ktime_ns = history.last_ktime_ns;
let dt_ns = record.ktime_ns.saturating_sub(prev_ktime_ns);
history.last_ktime_ns = record.ktime_ns;
```

A first sighting creates history and yields no interval. A zero or backwards delta yields no interval either, although the stored last timestamp has already been updated. A positive delta is added to that buffer's history, evicting its oldest duration when necessary.

The active-buffer selector is copied below without its explanatory comment:

```rust
fn pick_active_buffer(&self) -> Option<(u64, usize)> {
    let max_len = self
        .per_buffer
        .iter()
        .map(|(_, h)| h.durations.len())
        .max()
        .filter(|&len| len > 0)?;
    self.per_buffer
        .iter()
        .filter(|(_, h)| h.durations.len() == max_len)
        .min_by_key(|(_, h)| h.total_duration)
        .map(|(buffer, _)| (*buffer, max_len))
}
```

Only a record belonging to the selected buffer yields its newest interval. Other buffers still update their histories. The selector favors the longest nonempty history and breaks ties with the smallest cumulative duration. This is a reporting heuristic; it has no information about the compositor's active layer or which buffer reached the display.

### Worked example with alternating buffers

These are illustrative timestamps, not device measurements:

| Call time | Buffer | Delta against the same buffer |
| --- | --- | --- |
| 0 ms | A | First observation, none |
| 16.67 ms | B | First observation, none |
| 33.34 ms | A | 33.34 ms |
| 50.01 ms | B | 33.34 ms |
| 66.68 ms | A | 33.34 ms |

Calls arrive every 16.67 ms, while each buffer recurs every 33.34 ms. Kala's interval is the latter. Taking its reciprocal produces about 30 events per second for that selected stream, even though the combined call stream has about 60 calls per second. The tracker does not divide by the number of buffers. Its double-buffering and quad-buffering tests explicitly expect two or four times the base call interval.

Consequently, a low result can reflect buffer reuse, symbol ABI, filtering, or actual slow submission. Increasing a frequency based solely on that result cannot establish the cause. Use [FPS source diagnostics](/internals/fps-detection/) and presentation traces when comparing the value against an in-game counter.

## Polling, batching, and public API

`recv_with_deadline(timeout)` first drains its pending-PID queue. After yielding a duration, it puts that PID back at the end so remaining records can be consumed without waiting for a fresh readiness edge. When the queue is empty, it waits for readable ring descriptors with `mio`, converts readiness tokens back to PIDs, and resumes draining.

The deadline is computed when a poll is first needed. Pending data can return immediately. A requested zero timeout permits one nonblocking poll. `EINTR` retries within the remaining budget; another poll error is logged and returns `None`. The 1024-record pump limit can also end a drain before the kernel ring is empty under a stream of nonreportable records. `None` therefore needs context from attachments and logs; it does not prove that the app stopped drawing.

| API | What it provides |
| --- | --- |
| `recv_with_deadline(Duration)` | One `(Pid, Duration)` or `None` |
| `try_recv()` | Receive with a zero timeout |
| `recv_with_stats(Duration)` | A `FrameEvent` with PID, interval, pump latency, consumed records, and burst count |
| `target_info(pid)` | Attached symbol, tracked-buffer count, active buffer, and kernel counters |
| `kernel_stats(pid)` | Per-target counters, summed across CPUs |
| `as_raw_fd()` | Poller's descriptor for integration with an external readiness loop |
| `prune_dead_pids()` | Remove targets that no longer exist, based on `kill(pid, 0)` |
| `detach(pid)` / `detach_all()` | Remove targets and release probe resources |

`pump_latency_ns` measures the userspace pump call. It excludes the full path from app submission to delivery to a client, so it must not be published as end-to-end probe latency.

## Implementing a consumer

This standalone example uses the same dependency revision as Auriya. It is a separate project example, not an instruction to add a second dependency to Auriya:

```toml
[package]
name = "kala-reader"
version = "0.1.0"
edition = "2024"

[dependencies]
kala-ebpf = { git = "https://github.com/pavelc4/kala", rev = "7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40" }
```

The program below accepts a PID, receives for ten seconds, continues after a receive timeout, prints final counters, and detaches explicitly:

```rust
use kala_ebpf::FrameProbe;
use std::time::{Duration, Instant};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let pid: i32 = std::env::args()
        .nth(1)
        .ok_or("usage: kala-reader PID")?
        .parse()?;
    let mut probe = FrameProbe::new()?;
    probe.attach(pid)?;
    eprintln!("symbol: {:?}", probe.attached_symbol(pid));

    let end = Instant::now() + Duration::from_secs(10);
    while Instant::now() < end {
        if let Some((source_pid, dt)) =
            probe.recv_with_deadline(Duration::from_millis(50))
        {
            println!("pid={source_pid} interval_ms={:.3}", dt.as_secs_f64() * 1000.0);
        }
    }

    eprintln!("target: {:?}", probe.target_info(pid)?);
    probe.detach(pid)?;
    Ok(())
}
```

Build for `aarch64-linux-android` with an Android NDK, copy the binary to the rooted device, and pass a live graphics-producing PID. The [build guide](/development/building/) explains the repository's Android target and linker setup. Compiling this example on a host checks the Rust API; attachment still requires an Android environment with the corresponding library and kernel support.

For a preflight check, `kala_ebpf::check_support()` loads and verifies the embedded object, tries attaching on the calling process, immediately unloads it, and returns a `SupportReport`. `is_supported()` requires both `kernel_bpf_ok` and `uprobe_attach_ok`. Dynamic symbol discovery is reported separately because hardcoded fallback attachment can succeed. Self-attachment success still does not prove that another app will emit usable events.

## How Auriya integrates Kala

[`EbpfFrameStream`](https://github.com/pavelc4/auriya/blob/941a546af9e2383993fee3ef8066e2c889d5be6a/src/core/ebpf/stream.rs) creates the poller and starts a named `auriya-ebpf` thread. The thread owns `FrameProbe`; Tokio tasks send it `Attach` or `Detach` commands over `std::sync::mpsc` and receive a result over a Tokio oneshot channel.

The setup uses these exact operations:

```rust
let poll = Duration::from_millis(poll_interval_ms.clamp(1, 500));
let mut probe = FrameProbe::new().map_err(|e| anyhow!("kala init: {e}"))?;
```

```rust
let (cmd_tx, cmd_rx) = std_mpsc::channel::<Cmd>();
let (frame_tx, rx) = broadcast::channel(4096);
```

With no attachment, the worker blocks on `cmd_rx.recv()`. With targets attached, it drains queued commands and then calls `recv_with_deadline(poll)`. The configured poll interval is a maximum wait for the receive operation, not a fixed sampling period. Ready events can return sooner. Attach/detach callers wait at most one second for a reply; timing out does not cancel a command already queued on the worker.

The worker logs the first received interval for each PID and broadcasts only `frametime`. The original PID is dropped at this boundary:

```rust
let _ = frame_tx.send(frametime);
```

Each subscriber gets its own broadcast cursor. A lagging subscriber can lose older entries and receives a `Lagged` indication. If several PIDs are attached, their intervals share the same channel without PID labels. The consumers cannot separate those events afterward. Auriya's pipeline owns target selection and synchronizes detachments before new attachments through `sync_ebpf_pids` in `src/daemon/pipeline/apply.rs`.

### Consumption by FPS monitoring and FAS

`FpsMeter` maintains a separate receiver and a 30-duration window. It accepts intervals from 3 ms inclusive to below 500 ms, calculates the reciprocal of the mean duration, and expires eBPF readings after 750 ms without fresh data. It can then fall back to SurfaceFlinger or sysfs.

`FrameSource::drain_into_buffer` applies the same interval filter before pushing into FAS. `FrameSource::attach` only records the package name; the actual probe attachment belongs to `EbpfFrameStream`. `FrameBuffer` keeps measured and control histories separately. Control history can include synthetic stall durations, capped at 500 ms, while measured history excludes those synthesized values. The name `real_frametimes` means received intervals here; it does not add compositor presentation evidence.

FAS needs a usable buffer and target before it produces a frequency decision. Buffer warmup requires at least five durations and 500 ms. The controller also has a three-second waiting state, a 100 ms frame timeout, and a 750 ms stale-FPS limit. The full decision path is explained in [profile scheduling](/internals/profile-scheduler/).

## Failure diagnosis and cleanup

| Observation | Meaning and next check |
| --- | --- |
| Poller constructed, attachment failed | Inspect BPF load/verifier, permissions, candidate attempts, target PID, and library path |
| `submitted` remains zero after attach | The selected entry point may not run for that PID, or argument reads may fail |
| `submitted` rises, but few durations emerge | First sightings, zero deltas, inactive-buffer suppression, record limits, or consumer loss can account for the difference |
| `ring_drops` rises | Ring reservations failed; records were lost before userspace tracking |
| `arg_read_fails` rises | The kernel probe could not obtain argument 1; inspect the chosen ABI and platform support |
| FPS roughly divides by a buffer count | Compare the same-buffer reuse interval against the combined call stream |
| eBPF stops but FPS still appears | The monitor may have selected SurfaceFlinger or sysfs |
| No FAS controller | Stream initialization can fail while the daemon continues with other features |

Kala's log targets distinguish `loader`, `resolver`, `uprobe`, `tracker`, and `probe`. Auriya logs the selected attachment symbol, first interval, attach failures, broadcast lag, and kernel anomalies. Start with `auriyactl doctor`, `auriyactl info`, `auriyactl status`, and `/data/adb/auriya/daemon.log`; see [debugging](/development/debugging/) for collection commands.

Kernel ring-buffer and uprobe support, permissions, and SELinux policy all matter. Kernel version alone is insufficient to prove availability because configuration and vendor backports differ. This code does not contain a universal BTF prerequisite check, and constructor success cannot establish one.

`detach` removes the target and purges its pending-PID entries before deregistering the ring. Even a deregistration error leaves that target removed. Dropping the per-PID probe attempts to unload the program and drops its maps and descriptors. Counters disappear with those resources, which is why Auriya reads anomalies before detachment.

Packages matched by the [blacklist](/reference/blacklist/) are excluded from instrumentation. This changes observation behavior; it does not guarantee compatibility with an app's integrity checks. Kala's host tests exercise interval selection, alternating buffers, duplicate timestamps, history limits, churn, and symbol resolution. Kernel attachment, ROM ABI, and presentation accuracy require device validation.
