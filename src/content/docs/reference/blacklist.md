---
title: "blacklist.toml reference"
description: "Exclude package prefixes from eBPF attachment and understand reload behavior."
---

## Purpose and matching

`/data/adb/.config/auriya/blacklist.toml` supplies package prefixes that should not receive eBPF probes. The template is `toml/blacklist.toml`. The pipeline calls `is_tamper_sensitive` before attachment and detaches existing probes for a match.

Matching uses `starts_with`, not exact equality. A short prefix can exclude more packages than intended. Empty/whitespace-only entries are discarded while loading; an empty queried package does not match.

## File format

The primary key is `packages`, an array of strings. The loader also accepts alias `package` and an optional `[blacklist]` section containing the same array. It merges top-level and nested entries.

This reduced example uses one package present in the template:

```toml
packages = ["com.bcadigital.blu"]
```

Keep the other template entries you need when editing the installed file. Use the full intended package name unless you deliberately want a shared prefix.

## Reload behavior

The configuration loader reads the file at startup. The directory watcher reloads it on matching Modify/Create events and notifies the engine. Read failure returns without replacing the current list; parse failure logs a warning and retains the previous list. A successfully loaded empty list clears exclusions.

Excluded apps can still be monitored with available fallback sources. SurfaceFlinger/sysfs availability is device-dependent, so the blacklist cannot guarantee an FPS reading.

## Investigating compatibility

Some apps object to runtime instrumentation. Probe exclusion is a way to test that interaction. A crash alone does not establish a specific RASP vendor, breakpoint opcode, or protection mechanism. Preserve logs and compare the app with and without attachment before attributing a cause.

The blacklist controls Auriya probe attachment. It does not hide root or promise that protected apps will run. See [Kala](/internals/kala-research/) and [debugging](/development/debugging/).

Sources: `src/core/config/blacklist.rs`, `src/daemon/watcher/config.rs`, and `src/daemon/pipeline/`.
