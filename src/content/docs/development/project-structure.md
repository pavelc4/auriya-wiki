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
