---
title: "Requirements"
description: "Android, architecture, root, and optional frame-probe requirements."
---

## Device requirements

| Requirement | Supported configuration |
| --- | --- |
| Android | Android 13 or newer, API 33 minimum |
| Architecture | `arm64-v8a` / `aarch64` |
| Root manager | Magisk, KernelSU, or APatch |
| Permissions | Root for daemon control and privileged files; overlay permission for the optional HUD |

`module/customize.sh` enforces arm64 and API 33. The app's `minSdk` is 33 in `android/app/build.gradle.kts`, and `module.yaml` also declares API 33. The lower NDK platform value in the Rust CI build is a compilation setting; it does not lower the installed module's Android requirement.

## Frame-probe support

FAS consumes a shared stream created by the Kala integration. Kernel BPF and uprobe support, access permissions, and the device's Android libraries determine whether actual attachment works. Use `auriyactl doctor` and `auriyactl info` to inspect the device rather than relying on the kernel version alone.

When eBPF initialization fails, the daemon continues without a FAS controller. FPS monitoring can use the SurfaceFlinger listener or a supported sysfs source. Hardware-specific tuning also depends on which nodes and Binder services the ROM exposes.

See [FPS detection](/internals/fps-detection/), [Kala](/internals/kala-research/), and [installation](/getting-started/installation/).

## Check installation support separately from feature support

The minimum Android/ABI check permits installation. It does not certify a device's Binder transaction layouts, vendor sysfs controls, graphics submission symbols, or thermal sensors. Two phones on the same Android version can expose different capabilities.

| Feature | Additional requirement |
| --- | --- |
| Frame intervals from Kala | Kernel BPF ring buffers and uprobes, permitted BPF/perf operations, a usable 64-bit `libgui.so` candidate, and a target that calls it |
| Dynamic CPU/GPU requests | Supported control nodes/governors and writes accepted by the driver |
| Thermal preset | The vendor `sconfig` node and a meaningful ROM-specific mapping |
| SurfaceFlinger FPS | Available service/listener transaction and fresh callbacks |
| HUD/recording | App permissions and Android service lifecycle support |
| Discord presence | Configured integration, account state, network, and permitted foreground service |

`FrameProbe::new()` only constructs the userspace poller. Actual BPF verification/attachment happens later, so a constructed FAS controller is not proof of a valid target probe. An existing controller can also use an aggregate FPS fallback. Read [Kala's construction and attach path](/internals/kala-research/#construction-loading-and-attachment) when interpreting diagnostics.

Before choosing hardware-specific values, collect `doctor --hw-dump`, supported refresh rates, and available governors from the actual phone. The project does not maintain a claim that every SoC, kernel version, or root-manager configuration supports every optional feature.
