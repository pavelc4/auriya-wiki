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

FAS requires a working Kala eBPF frame stream. Kernel BPF and uprobe support, access permissions, and the device's Android libraries determine whether attachment works. Use `auriyactl doctor` and `auriyactl info` to inspect the device rather than relying on the kernel version alone.

When eBPF initialization fails, the daemon continues without a FAS controller. FPS monitoring can use the SurfaceFlinger listener or a supported sysfs source. Hardware-specific tuning also depends on which nodes and Binder services the ROM exposes.

See [FPS detection](/internals/fps-detection/), [Kala](/internals/kala-research/), and [installation](/getting-started/installation/).
