---
title: "CI/CD workflows"
description: "Build jobs, module artifacts, release publication, and workflow side effects."
---

## Workflows and jobs

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Build workflow jobs and artifact transport">
  <img class="diagram-light" src="/diagrams/ci-build-en-light.svg" width="452" height="1095" alt="Manual setup precedes parallel Rust and Android jobs. Their artifacts feed packaging, then the module ZIP and checksum feed optional completion or failure notifications." />
  <img class="diagram-dark" src="/diagrams/ci-build-en-dark.svg" width="452" height="1095" alt="Manual setup precedes parallel Rust and Android jobs. Their artifacts feed packaging, then the module ZIP and checksum feed optional completion or failure notifications." />
  <figcaption>Build dependencies and the files passed between jobs. <a href="/diagrams/ci-build-en-light.svg">Open full diagram</a>. <a href="/diagrams/ci-build-en.mmd">Mermaid source</a>.</figcaption>
</figure>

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

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Release preparation and publication">
  <img class="diagram-light" src="/diagrams/ci-release-en-light.svg" width="424" height="1922" alt="Manual releases publish a version commit and tag before tagged builds. Successful packaging permits release upload, then update.json is committed and pushed. A failed package skips release publication." />
  <img class="diagram-dark" src="/diagrams/ci-release-en-dark.svg" width="424" height="1922" alt="Manual releases publish a version commit and tag before tagged builds. Successful packaging permits release upload, then update.json is committed and pushed. A failed package skips release publication." />
  <figcaption>Repository changes and artifact publication have distinct stages. <a href="/diagrams/ci-release-en-light.svg">Open full diagram</a>. <a href="/diagrams/ci-release-en.mmd">Mermaid source</a>.</figcaption>
</figure>

Manual release setup removes an optional leading `v`, adds `.0` to a two-component version, updates `Cargo.toml` and `Cargo.lock`, commits, tags, and pushes. Tag-triggered setup uses the supplied tag. Downstream release jobs check out the resolved tag.

The final release job uses `softprops/action-gh-release@v3` with generated release notes and requests upload of the ZIP, archive checksum, and standalone APK. It then checks out `main`, rewrites `update.json`, commits when changed, and pushes. The changelog URL points to the latest GitHub release. The workflow does not extract notes from a local `CHANGELOG.md`.

These are publishing actions performed by the workflow. Running a local documentation build does not invoke them.

## Notifications and failures

`telegram-notify` can send a start message, upload a completed ZIP, send a failure message, and delete the start message. Completion/failure notifications depend on a start message ID. Build/package failures block dependent build work; the release job additionally requires successful packaging. Telegram requests use curl and should be assessed from the returned API result, not only the action exit status.

`module.yaml` declares API 33 minimum, `arm64-v8a`, tags `system`, `daemon`, and `utility`, and asset pattern `auriya-*-release.zip`. The native API 26 compilation flag does not change that installation requirement.

Sources: both workflow files, `.github/actions/setup-tools/action.yml`, `.github/actions/package-module/action.yml`, `.github/actions/telegram-notify/action.yml`, `Cargo.toml`, `android/app/build.gradle.kts`, and `module.yaml`.

## Job dependencies and artifact transport

```text
Build:   setup -> {rust-binary, android-apk} -> package -> notify
Release: setup -> {rust-binary, android-apk} -> package -> release
```

Each job has its own checkout and filesystem. Setup completing first does not preserve its installed files or Git credential helper into another job; those jobs repeat the tool-setup action. The dependency edge passes status and declared outputs, while `upload-artifact`/`download-artifact` carry files.

The Rust artifact includes `auriya*` release files, including the CLI and individual checksum files. The package job downloads it into the expected target directory. The APK artifact is downloaded into the working directory, so the package action searches for exact `app-arm64-v8a-release.apk`, then an arm64 APK wildcard, then an APK under an `app` path. It copies the first match into the ZIP staging area and also creates a standalone copy in that job.

The uploaded `auriya-module` artifact currently includes only `build/release/*.zip` and `*.sha256`. The later release job downloads that artifact but requests `build/release/auriya-app.apk` too. The standalone APK is not carried by that artifact glob. Its existence in the package job does not guarantee it exists in the release job; inspect release upload output when expecting a standalone APK asset. The module ZIP can still contain the APK staged inside it.

## Package generation in order

1. Copy `module/*` to staging, seed `config/` from `toml/*.toml`, and try fallback template locations when copying fails.
2. Locate/copy the manager APK and require the native daemon. Missing CLI or APK prints a warning.
3. Generate checksums from the staged native binaries.
4. Read version, short SHA, and commit count; update only the staged `module.prop` metadata.
5. Remove staging placeholders, compress with Deflate through 7-Zip, and write an archive checksum.
6. Publish filenames/version/size outputs and an Actions summary, then upload selected artifacts.

Most packaging shell commands run under `set -e`, but selected copy operations explicitly ignore errors. A green package job therefore needs its warnings and content inspected when diagnosing missing optional files. The archive checksum verifies that archive, while binary checksums serve the installer.

## Validation and publication limits

The reviewed workflows do not run `cargo test`, Clippy, formatting checks, or Gradle tests as separate gates. They compile/package and publish according to the jobs shown. Report source/test verification separately from a green workflow run.

Manual release preparation changes version files, creates a commit/tag, and publishes them before downstream compilation. A later build failure does not roll those repository effects back. A tag-triggered release follows that tag instead. The final `update.json` commit is another publication step, separate from uploading a GitHub release.

Telegram notification is also an external action. Its success depends on configured credentials and returned API results, and absence of a start-message ID suppresses completion/failure notification paths. None of these publication/notification operations is part of a local wiki build.
