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

## Change the complete path

Trace a requested behavior from its caller to the consumer before editing it. A new IPC command reaches the parser, command type, handler, context method, CLI/app caller, response handling, and protocol documentation. A new telemetry field reaches the collector, Rust snapshot/serialization, Kotlin parser/model, and any UI/export using it. Keep an absent reading distinct from a measured zero where the schema supports that distinction.

For a configuration key, test both a missing-key default and an explicit value. Parse and serialize it through the manager as well as Rust; otherwise an unrelated app save can drop the value. Distinguish startup recovery from runtime reload behavior, and state whether a restart is required.

## Tests that answer the behavior question

Use exact observations for pure policy and controller tests: package/whitelist/power/PID state for a policy decision, or interval/target/margin/class for an action. Exercise error/restore paths for device adapters and stream closure/lag for consumers. Avoid a test that merely repeats a constant without checking a resulting behavior.

Host tests cannot certify a hardcoded Android transaction. For Binder changes, record the target SDK/descriptor, request layout, reply/readback, fallback, and cleanup. For eBPF changes, keep kernel record layout and userspace decoding in agreement and test the real attachment path on a supported device.

The [build guide](/development/building/) gives commands. Report the actual exit/result and any unavailable device check. A successful packaging job is not a substitute for tests, and ignored benchmarks or fixture-dependent tests must be named as such.

## Keep documentation usable for implementation

Explain inputs, execution order, data ownership, formula/units, source links, failure behavior, and restore behavior for the changed subsystem. Include a short real excerpt or a complete labeled example when it helps a reader implement a consumer. Keep examples separate from device measurements, and pin dependency-specific explanations to their revision.

Update both language versions and validate generated anchors after changing headings. For visual changes, verify light/dark themes, narrow layouts, keyboard interaction, table/code scrolling, and source diagrams. Commit source/content and site-style changes as separate logical changes when they can be reviewed independently.
