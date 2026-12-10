---
title: "Contributing"
description: "Prepare a focused change and report the validation that actually ran."
---

## Prepare a change

Use the [Auriya repository](https://github.com/pavelc4/auriya) for daemon, CLI, and Android changes. Keep documentation changes in the wiki repository. Read the code paths affected by the change and keep English/Indonesian pages aligned when behavior changes.

Add a regression test for behavior changes and run checks for the affected component. [Building](/development/building/) explains host versus device targets, Android tests, benchmarks, and documentation validation. A host test does not verify Binder or hardware writes on a phone.

## Describe the result

Explain the concrete problem, the resulting behavior, and the checks that ran. Include failed or unavailable checks. Keep a commit focused on one logical change so a reviewer can assess and revert it independently.

For configuration changes, update the Rust type and consumer, template in `toml/`, and Kotlin model/parser under `android/app/src/main/kotlin/dev/auriya/shared/`. Check both reading and rewriting of the value.

## Report a problem

Use the [issue reporting guide](/development/debugging/#issue-reporting-guide). Include the installed version, device/ROM/kernel, root manager, reproduction steps, and relevant diagnostics. Review exported files before sharing them.

Keep signing material, credentials, and personal device data out of commits. Match the surrounding Rust/Kotlin formatting and naming.
