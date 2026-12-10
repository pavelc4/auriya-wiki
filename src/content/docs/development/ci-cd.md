---
title: "CI/CD workflows"
description: "Build jobs, module artifacts, release publication, and workflow side effects."
---

## Workflows and jobs

| File | Trigger | Permission |
| --- | --- | --- |
| `.github/workflows/build.yml` | Manual `workflow_dispatch` | `contents: read` |
| `.github/workflows/release.yml` | Pushed `v*` tag or manual dispatch with required `version` input | `contents: write` |

The build jobs use `ubuntu-24.04`. Setup precedes parallel `rust-binary` and `android-apk` jobs, followed by packaging. The build workflow ends with notification; the release workflow publishes only when packaging succeeds and the run is not cancelled.

## Shared setup

`.github/actions/setup-tools/action.yml` installs Temurin Java 26, Android NDK r29, nightly Rust with `aarch64-linux-android` and `rust-src`, prebuilt `bpf-linker` 0.11.0, `cargo-ndk`, and the compression tools `p7zip-full` and `zstd`.

Setup also configures a Git credential helper for private dependencies. CI generates `android/signing.properties` and checks out private signing material for the APK. Keep those values in repository secrets; the documentation contains only their configuration roles.

## Binary and app builds

The Rust job adjusts the configured NDK path, then runs:

```sh
cargo ndk -t aarch64-linux-android --platform 26 -- build --release --bin auriya --bin auriyactl
```

It strips binaries, writes individual checksums, and uploads `rust-binary` from `target/aarch64-linux-android/release/auriya*`. Cargo caching uses the lockfile hash and the registry/Git caches.

The Android job runs `./gradlew :app:assembleRelease` from `android/`, supplying `DISCORD_CLIENT_ID` from an Actions variable or secret. It uploads `android-apk` from `android/app/build/outputs/apk/release/*.apk`.

## Packaging and artifacts

`package-module` copies the module template and `toml/*.toml` into staging, locates the downloaded APK, and adds the Rust binaries plus checksums. The daemon binary is required; missing CLI/APK files generate warnings. Configuration copying also has fallback paths.

| Output | Meaning |
| --- | --- |
| `auriya-<version>-<count>-<SHA>-<type>.zip` | Flashable module, with `debug` or `release` packaging label |
| ZIP filename plus `.sha256` | Archive checksum |
| `auriya-app.apk` | Standalone manager copy staged for release publication |
| `auriya-module` | Actions artifact containing ZIP and archive checksum |

Both workflows use release compilation commands; the `debug` package label does not select a Gradle debug APK. The package action reports artifact sizes in the Actions summary.

Version comes from `Cargo.toml`, the short SHA from Git, and module `versionCode` from `git rev-list --count HEAD`. Release packaging checks out full history. Build packaging uses a default checkout, so its count can reflect shallow history. Android's default versionCode is calculated from semantic version unless a Gradle property overrides it; it is separate from the module's commit count.

## Release publication

Manual release setup removes an optional leading `v`, adds `.0` to a two-component version, updates `Cargo.toml` and `Cargo.lock`, commits, tags, and pushes. Tag-triggered setup uses the supplied tag. Downstream release jobs check out the resolved tag.

The final release job uses `softprops/action-gh-release@v3` with generated release notes and uploads the ZIP, archive checksum, and standalone APK. It then checks out `main`, rewrites `update.json`, commits when changed, and pushes. The changelog URL points to the latest GitHub release. The workflow does not extract notes from a local `CHANGELOG.md`.

These are publishing actions performed by the workflow. Running a local documentation build does not invoke them.

## Notifications and failures

`telegram-notify` can send a start message, upload a completed ZIP, send a failure message, and delete the start message. Completion/failure notifications depend on a start message ID. Build/package failures block dependent build work; the release job additionally requires successful packaging. Telegram requests use curl and should be assessed from the returned API result, not only the action exit status.

`module.yaml` declares API 33 minimum, `arm64-v8a`, tags `system`, `daemon`, and `utility`, and asset pattern `auriya-*-release.zip`. The native API 26 compilation flag does not change that installation requirement.

Sources: both workflow files, `.github/actions/setup-tools/action.yml`, `.github/actions/package-module/action.yml`, `.github/actions/telegram-notify/action.yml`, `Cargo.toml`, `android/app/build.gradle.kts`, and `module.yaml`.
