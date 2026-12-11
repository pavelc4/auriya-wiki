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

## Dependency and eBPF build behavior

The reviewed `Cargo.lock` pins Kala to `7fcd5ff3e5bd4d1bbeb5816e7df5a429d8020a40`. Its `build.rs` uses a packaged BPF asset when available, but regenerates it if the asset is missing or `KALA_REBUILD_BPF` is present in the environment. The variable is checked for presence, so setting it to `0` does not disable rebuilding; remove it from the environment to avoid that explicit trigger.

Rebuilding invokes the standalone `ebpf` crate for `bpfel-unknown-none`, resolves nightly rustc through rustup, and copies the built object into the library's assets. This path needs its own nightly/rust-src/BPF linker setup and can run even when the outer build targets the host. Do not treat a host Cargo target as proof that no BPF build script will execute.

For the standalone consumer in [Kala](/internals/kala-research/#implementing-a-consumer), compiling on a host checks API usage. Running it requires the Android library, kernel features, permissions, and a usable target PID. `cargo check` does not execute attachment or verify FPS accuracy.

## Device test runner

The configured runner pushes each test binary to `/data/local/tmp/auriya-test-<binary-name>`, makes it executable, runs it, captures an explicit exit marker, and removes that temporary binary. It uses `ANDROID_SERIAL` when set and otherwise asks adb for a serial. Select the intended phone when several devices are connected.

```sh
ANDROID_SERIAL=YOUR_DEVICE_SERIAL cargo test
AURIYA_TEST_ROOT=1 cargo test
```

`YOUR_DEVICE_SERIAL` is a placeholder. The second form runs the remote binary through `su` for privileged tests. The default is the adb shell user. Root test execution and actual device writes need an appropriate test device and known test scope; host parsing/control tests remain separate.

## Match validation to the changed boundary

| Change | Useful validation |
| --- | --- |
| Policy/control math | Host regression test with exact input observations and expected action |
| TOML field | Rust parse/save plus Kotlin parse/serialize round trip and default template |
| Binder adapter | Host helper tests and on-device descriptor/transaction/readback |
| Frame probe integration | Host stream/tracker logic plus target attach, counters, and source comparison on-device |
| App state/recording | Gradle tests and the relevant lifecycle/permission path on Android |
| Wiki | Production build, content/local-link validation, rendered themes and narrow layouts |

Keep the exact command, target, and result with a change. A packaged release build alone is not evidence that tests ran. The existing build/release workflows are described in [CI/CD](/development/ci-cd/).

## Diagram assets

Mermaid sources live in `public/diagrams/*.mmd`, with reviewed light/dark SVG outputs beside them. Documentation loads those SVGs directly, so the browser does not download or execute Mermaid to read a page. When a diagram changes, render both theme variants from the same source and verify labels, intrinsic dimensions, alternative text, and the source link. The installed Mermaid package remains available as an authoring dependency.
