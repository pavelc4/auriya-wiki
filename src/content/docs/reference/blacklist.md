---
title: "blacklist.toml reference"
description: "Exclude package prefixes from eBPF attachment and understand reload behavior."
---

## Purpose and matching

<figure class="architecture-diagram" tabindex="0" role="region" aria-label="Probe exclusion and reload">
  <img class="diagram-light" src="/diagrams/blacklist-en-light.svg" width="536" height="1442" alt="Load blacklist prefixes on startup or file change. Successful parse replaces the list, failures retain it. A prefix match skips or detaches probes while monitoring and profile policy keep separate rules." />
  <img class="diagram-dark" src="/diagrams/blacklist-en-dark.svg" width="536" height="1442" alt="Load blacklist prefixes on startup or file change. Successful parse replaces the list, failures retain it. A prefix match skips or detaches probes while monitoring and profile policy keep separate rules." />
  <figcaption>Exclusion applies to probe attachment. <a href="/diagrams/blacklist-en-light.svg">Open full diagram</a>. <a href="/diagrams/blacklist-en.mmd">Mermaid source</a>.</figcaption>
</figure>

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

## Implementation and scope

The current predicate is:

```rust
pub fn is_tamper_sensitive(pkg: &str) -> bool {
    let trimmed = pkg.trim();
    match trimmed.is_empty() {
        true => false,
        false => match BLACKLIST.read() {
            Ok(guard) => guard.iter().any(|p| trimmed.starts_with(p)),
            Err(_) => false,
        },
    }
}
```

There are no wildcards, regular expressions, negative exceptions, or exact-match markers. For example, illustrative prefix `com.example.bank` also matches `com.example.bank.beta` and `com.example.bankother`. A literal `*` is simply a character in a prefix. The lock-error path returns false, so a failed read lock does not become an exclude-all mode.

The loader trims entries and merges arrays, then replaces the global list under a write lock. File absence does not restore an embedded hardcoded bank list: the process begins with an empty list and the installed template supplies exclusions. Deleting the file during runtime is also different from successfully loading `packages = []`, because a read failure retains prior memory.

Blacklist matching gates probe synchronization, not whitelist membership, all profile effects, all telemetry, or root visibility. A package can be both whitelisted and probe-excluded. For a compatibility test, preserve the current list, add the intended full prefix, confirm reload in logs, reopen the app, and compare attachment logs. A successful app launch alone cannot attribute the cause to a particular protection mechanism.
