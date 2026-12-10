---
title: "Building"
description: "Host tests, Android cross-compilation, app builds, and wiki validation."
---

## Rust target selection

`.cargo/config.toml` sets `aarch64-linux-android` as the default target. Its linker path points at `/opt/android-ndk`, and its runner is `bash .cargo/adb-runner.sh`. A plain `cargo test` cross-compiles and uses that runner on a connected device.

From the Auriya repository root, select a host target explicitly for workstation builds:

```sh
cargo build --target x86_64-unknown-linux-gnu
cargo test --target x86_64-unknown-linux-gnu
cargo fmt --all -- --check
cargo clippy --target x86_64-unknown-linux-gnu --all-targets --all-features -- -D warnings
```

Host tests cover portable logic. They cannot establish that device Binder services, sysfs writes, or eBPF attachment work. To lint the configured Android target, use `cargo clippy --all-targets --all-features -- -D warnings` with the Android toolchain installed.

## Android Rust binaries

CI installs Rust nightly with `rust-src`, Android NDK r29, `bpf-linker`, and `cargo-ndk`. It adjusts the configured NDK path and builds both binaries:

```sh
cargo ndk -t aarch64-linux-android --platform 26 -- build --release --bin auriya --bin auriyactl
```

API 26 here is the native compilation platform. The installed module and manager require Android API 33. The release profile uses `opt-level = "z"`, fat LTO, one codegen unit, abort-on-panic, and symbol stripping.

`kala-ebpf` is a Git dependency. Use the toolchain in `.github/actions/setup-tools/action.yml` to reproduce CI instead of assuming the dependency never builds its eBPF object.

## Android manager

Gradle includes `:app`. It uses `minSdk = 33`, `targetSdk = 37`, and compile SDK 37 with minor API level 1. CI runs Java 26; app bytecode compatibility is Java 21. The app version follows `Cargo.toml` unless Gradle properties override it.

From `android/`:

```sh
./gradlew test
./gradlew :app:assembleRelease
```

Signing configuration is described in `android/signing.properties.example`. A local release build falls back to debug signing when the real signing properties are absent. CI supplies private signing material. `DISCORD_CLIENT_ID` comes from local properties or the environment for builds that configure Discord integration.

## Benchmarks

`Cargo.toml` registers the Criterion benchmark `hot_paths` at `tests/bench/hot_paths.rs`. Criterion is a development dependency only outside Android. Run it on the host:

```sh
cargo bench --target x86_64-unknown-linux-gnu --bench hot_paths
```

Benchmark output depends on the machine and build. No device performance figures are implied by the presence of the benchmark suite.

## Documentation site

From this wiki checkout (`wiki/` when nested under Auriya, or the standalone wiki repository):

```sh
bun install --frozen-lockfile
bun run dev
bun run build
bun run validate
bun run preview
```

The development and preview scripts use port 3000. Production output goes into `dist/`; validation checks Markdown and generated local links. The current `@astrojs/check` rejects TypeScript 7, so `bun run astro check` is not a working type-check command with this lockfile. Build and content validation remain separate checks.
