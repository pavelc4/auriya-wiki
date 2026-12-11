---
title: "Project structure"
description: "The current source tree and the module packaging layout."
---

## Source tree

```text
auriya/
├── src/
│   ├── main.rs
│   ├── bin/auriyactl.rs
│   ├── cli/
│   ├── common/
│   ├── core/
│   │   ├── config/
│   │   ├── policy/
│   │   ├── fas/
│   │   ├── fps/
│   │   ├── ebpf/
│   │   ├── profile/
│   │   ├── scaling/
│   │   ├── stats/
│   │   ├── status/
│   │   ├── telemetry/
│   │   ├── pid/
│   │   └── logger/
│   ├── daemon/
│   │   ├── engine/
│   │   ├── context/
│   │   ├── model/
│   │   ├── pipeline/
│   │   ├── ipc/
│   │   ├── watcher/
│   │   └── diag/
│   └── platform/
├── android/app/src/main/kotlin/dev/auriya/
│   ├── app/
│   └── shared/
├── toml/
│   ├── settings.toml
│   ├── gamelist.toml
│   └── blacklist.toml
├── module/
├── tests/
│   └── bench/hot_paths.rs
├── .cargo/
├── .github/
├── Cargo.toml
└── module.yaml
```

`android/settings.gradle.kts` includes only `:app`. The `dev.auriya.shared` package contains configuration models and parsing inside that module. Root-shell code is in the app's `data/RootShell.kt`.

Use [components](/architecture/components/) for ownership within `src/`, [building](/development/building/) for commands, and [CI/CD](/development/ci-cd/) for packaging.

## Generated module payload

The package action stages module scripts and metadata plus `config/*.toml`, `libs/aarch64/auriya`, optional `libs/aarch64/auriyactl`, binary checksums, and `libs/app/auriya-app.apk`. This layout is generated under `build/release/module/`; those payload files need not exist in a fresh source checkout.

Installation moves configuration into `/data/adb/.config/auriya/`, deploys binaries into the module's `system/bin/`, attempts APK installation, and removes staging files. See [module lifecycle](/architecture/module-lifecycle/).

## Follow a behavior through its files

| Behavior | Reading order |
| --- | --- |
| Automatic profile | `engine/loop.rs`, `pipeline/ingest.rs`, `pipeline/decide.rs`, `core/policy/mod.rs`, `pipeline/apply.rs` |
| Frame-driven action | `core/ebpf/stream.rs`, `core/fas/source.rs`, `buffer.rs`, `controller.rs`, `compute.rs`, `pipeline/fas.rs` |
| Socket command | `daemon/ipc/commands.rs`, `types.rs`, `handlers.rs`, then the relevant `daemon/context/` method |
| Stats field | `daemon/context/telemetry.rs`, `core/stats/snapshot.rs`, the collector, then Kotlin `StatsModels.kt` |
| Configuration edit | Rust config type, `toml/` template, Kotlin model/`TomlParser.kt`, then its daemon consumer |
| Android side effect | `pipeline/actuator.rs`, then `platform/binder/actuators/` or the direct platform helper |

Paths in the first column's descriptions are relative to `src/` where appropriate. `mod.rs` files expose modules and shared types, but many implementations are split into subdirectories; older references to a single `daemon/engine.rs` or root-level TOML template may no longer match the checkout.

## App package ownership

Under `android/app/src/main/kotlin/dev/auriya/app/`, `viewmodel/` coordinates screen state, `data/stats/` owns stream parsing and recording, `service/` owns overlay/recording/tile/Discord services, `data/update/` owns OTA logic, `discord/` owns that protocol/auth integration, and `util/` includes watchdog/exit/version diagnostics. The shared package is in the same Gradle app module, not an independent `:shared` module.

Private recording data and generated app files are runtime artifacts. Module staging, Rust targets, Gradle outputs, and wiki `dist/` are build outputs. A nested `wiki/` or local `kala/` checkout is its own repository/reference; it is not automatically part of the Auriya source payload or Cargo dependency resolution. `Cargo.lock` identifies the actual Kala Git revision used by the Rust build.

Use [components](/architecture/components/) for lifetimes and [data model](/architecture/data-model/) for state ownership. A source directory named `core` alone does not prove that all its functions are hardware-independent; verify the actual imports/calls when extracting host-testable logic.
