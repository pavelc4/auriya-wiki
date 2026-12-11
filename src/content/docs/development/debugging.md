---
title: "Debugging and troubleshooting"
description: "Collect daemon, Android app, Binder, and hardware evidence before changing state."
---

## Start with read-only diagnostics

Run these from a root terminal on the affected phone:

```sh
auriyactl doctor
auriyactl status
auriyactl fg
auriyactl config validate
```

`doctor` checks daemon IPC, Binder, available HALs, eBPF support, configuration, and crash markers. `fg` inspects the focused task, game-list membership, GameManager mode, display rate, and available GPU memory. For a new kernel or device, capture `auriyactl doctor --hw-dump` and `auriyactl info` too.

These reports describe the phone on which they run. A missing HAL, sysfs node, or FPS source can be a device capability gap. Compare the report with the specific feature that failed.

## Logs and forensic snapshots

| Evidence | How to read it |
| --- | --- |
| Recent daemon log | `auriyactl log -n 100` |
| Following new daemon events | `auriyactl log -f` |
| Panic report | `auriyactl log --crash` |
| Local daemon DropBox | `auriyactl log --dropbox` |
| Live JSON stats | `auriyactl stats --stream --json --interval-ms 1000` |
| Terminal telemetry | `auriyactl monitor`, or `auriyactl monitor -1` for lines |

The main files are under `/data/adb/auriya/`: `daemon.log`, `crash.log`, `boot_error.log`, `alive.marker`, `signal.marker`, and `dropbox/`. `daemon.log.old` is used by CLI restart; `restart.log` captures that launch. Save relevant files before restart, `log --clear`, or uninstall.

Log correlation uses `run`, optional `sess`, and `seq` tags. Match them across related events instead of assuming two nearby wall-clock timestamps belong to the same session. The local daemon DropBox retains ten reports and applies event cooldowns. Tags include `DAEMON_PANIC`, `DAEMON_SIGNAL`, `DAEMON_UNCLEAN_EXIT`, `DAEMON_STALL`, `BINDER_SERVER_DIED`, `BINDER_TX_MISMATCH`, `VENDOR_CLOBBER`, `FOCUS_THRASH`, `EBPF_ATTACH_FAIL`, and `APPLY_ERR`.

The daemon watchdog runs outside Tokio. It checks every two seconds and records a non-idle in-flight job older than ten seconds, including thread wait channels. A report is evidence of the observed stall state, not a complete diagnosis of its cause.

For additional tracing, run `auriyactl set-log debug`, reproduce the issue, then return to `auriyactl set-log info`. File reload does not apply a new logging filter.

## Android app stalls and exits

The app has a foreground-only `UiWatchdog`. Its default checks are two seconds apart and flag a main-loop stall after four seconds, with a 30-second report cooldown. `UI_STALL` includes the main thread stack and selected other thread stacks. Debugger attachment suppresses stall reports.

`ExitInfoCollector` reads new Android historical exit records for ANR, Java/native crash, low-memory kill, signal, excessive resource use, and initialization failure. Available system trace excerpts are bounded to 32 KiB. Version/protocol skew checks compare app and daemon versions plus protocol version 1.

Use the manager's log export to collect app evidence with daemon and system evidence. `LogExporter` writes `/sdcard/Download/AuriyaLogs.tar.gz`, including available daemon/UI DropBox reports, configuration, CLI diagnostics, kernel/pstore data, Android crash/ANR evidence, and hardware maps. Text from selected sources is redacted; some files are copied as bytes. Review the archive before sharing, since redaction does not cover every file or personal detail.

Sources for app diagnostics are `android/app/src/main/kotlin/dev/auriya/app/util/UiWatchdog.kt`, `ExitInfoCollector.kt` in that directory, and `android/app/src/main/kotlin/dev/auriya/app/data/LogExporter.kt`.

## Daemon unreachable

Check `boot_error.log`, `crash.log`, the main log, and `logcat -s auriya`. Confirm the installed binary exists, the process is running, and the socket was created. Inspect SELinux denials if access fails. Socket existence alone does not prove responsiveness; `auriyactl ping` sends a real request.

After preserving evidence, `auriyactl restart` runs the local stop/relaunch path. It renames the current log and starts the module service. See [restart behavior](/reference/commands/#restart-behavior).

## Game or FPS not detected

Compare `auriyactl fg` with `auriyactl list-games`. Check the exact package and PID. Screen-off forces powersave; battery saver has a whitelist exception. Injection changes the selected package but cannot create a live process. Clear test overrides with `auriyactl clear-inject`.

Check `auriyactl get-fps`, source information in `status`, and eBPF diagnostics. Initialization, per-PID attachment, receiving frames, and generating stats are separate steps. Blacklist matches intentionally suppress attachment. SurfaceFlinger or sysfs can supply fallback FPS; fallback percentiles are not measured frame distributions. See [FPS detection](/internals/fps-detection/) and [telemetry](/reference/stats-api/).

## Display or game actions fail

Inspect `auriyactl binder probe`, `binder display`, `binder thermal`, `get-rates`, and the relevant diagnostics. Verify the configured game switch and supported rates. The actuator queue can drop commands when saturated, and a successful enqueue does not confirm a vendor readback. There is no current `auriyactl binder test` command.

Manual actuator commands change device state. When testing one, record the original state and restore it afterward. Use [the CLI reference](/reference/commands/) and each command's `--help` for the installed syntax.

## Issue reporting guide

Open an issue at [Auriya GitHub Issues](https://github.com/pavelc4/auriya/issues) with the installed app/daemon version, device and SoC, Android/ROM/kernel, root manager, affected package, reproduction steps, expected result, actual result, and relevant logs. Include the time/session where the issue occurred and state whether it reproduces after a clean reboot.

Attach a reviewed diagnostic export or the relevant excerpts. Describe missing data as missing, and keep device measurements tied to their actual run. Do not copy example hardware output as if it came from your phone.

## Find the first failing boundary

| Evidence | Boundary to investigate |
| --- | --- |
| No process, boot error exists | Root/instance/configuration/startup path |
| Process exists, no responsive socket | Listener startup, permissions/SELinux, or event/task stall |
| Wrong package/PID | Callback mapping, injection, procfs candidates, cache, and liveness |
| Correct game, attach error | BPF verification, permission, libgui symbol, or target scope |
| Attach succeeds, no intervals | Entry point activity, argument reads, ring counters, buffer tracker |
| Intervals exist, displayed FPS differs | Filtering, windows, source fallback, buffer recurrence, and snapping |
| State says requested, hardware differs | Actuator queue, adapter error policy, vendor overwrite, and readback |
| App alone stalls | Main thread stacks, app stream/save path, lifecycle, and historical exit evidence |

For Kala, `submitted`, `ring_drops`, and `arg_read_fails` describe different stages. A constructor success only establishes poller setup. For Binder, matching descriptors do not establish correct transaction numbers or offsets. Use the detailed [Kala](/internals/kala-research/) and [Binder](/internals/binder-ipc/) paths to avoid treating those milestones as interchangeable.

## Interpret watchdog and crash reports

The UI watchdog posts a main-looper ping and waits for it to clear. A report captures stacks when that ping remains pending past its threshold, excluding debugger sessions. It is not the same event as Android declaring an ANR. Historical exit information may provide a later system reason and trace that should be compared with the app report.

The daemon watchdog records a non-idle job that outlived its threshold. A wait channel can show where a thread was sleeping, but does not identify every cause or all prior lock owners. A panic report and a signal marker are also separate evidence paths. Keep `run`/session/sequence information so an old marker is not attributed to the new process.

When reproducing, record the last successful action, the changed configuration, and whether the problem is before or after sleep/app switch. Restarting can rename/clear logs and reset caches/probes, changing the symptom. Preserve the first run before using restart as a recovery step.
