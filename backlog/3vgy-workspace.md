---
status: done  # todo | done | dropped
priority: p1  # p1 (high) | p2 | p3 (low)
created: 2026-12-21
---
# Serve a local workspace with recoverable Git changes

## Summary

Start Space in a Linux VM, open one folder from the host browser and save a real note. The same note must survive a restart, a lost reply and an interrupted save. This sets the rules for every later edit, including work done while the browser is closed.

## Decisions

- The user picks the folder at startup. Existing files, branch history and unrelated staged work stay intact.
- The local service owns writes and records exactly which changes succeeded.
- The first usable build must work without the internet or Codex.

## Outcome

The local app opens one existing folder and saves notes with a durable Git history. Undo and retry survive restart. An ambiguous reversal preserves the current content. Unsafe Git state leaves the workspace readable. Use the pinned runtime and loopback address in the README. Large-workspace responsiveness remains to be measured in asds.

---

# Agent notes

## Spec

**Prerequisites** — First in the [v1 queue](../AGENTS.md#autonomous-v1-run). The checkout starts with documentation and a [prototype](../docs/product/mockup.html). Build the actual service and a minimal usable browser path with real disk I/O. The full editor and history UI belong to [9u5f](9u5f-notes.md).

**Delivery**

- Follow the [stack](../docs/architecture/design.md#technology-stack) and [startup matrix](../docs/architecture/design.md#one-workspace-per-instance). Pin a compatible Node runtime and dependencies with a lockfile. Serve bundled React/Vite assets, same-origin HTTP and one WebSocket per window on one port. Use shared TypeScript schemas with runtime validation. Render the [first launch](../docs/product/README.md#first-launch), list the tree, create, open, edit and save a note, then show its durable change and undo.
- Enforce root, session, window, origin and host checks. Protect Git and recovery files, reject link escapes and stale sessions, and serve resources by reference. Reconcile from a server snapshot after disconnect. Build the [action catalog](../docs/architecture/design.md#space-api-and-visible-results) for discovery, validated workspace operations and acknowledged commands sent to a specific window. Add each feature's actions as it lands.
- Implement [version boundaries](../docs/architecture/design.md#version-boundaries), [save recovery](../docs/architecture/design.md#saving-and-recovery) and [selective reversal](../docs/architecture/design.md#selective-undo-and-redo). Serialize writes, recheck base versions, persist operation identity, origin, affected paths, assignment and change metadata. Require a reconstructible result before acknowledging. Bind deletion approvals to the user, exact targets and revisions, including redo. Make grouped undo membership durable.
- Distinguish external edits and the service's own changes. Account for uncommitted inputs, ignored records, empty directories, unrelated staging, index conflicts and changed branch tips. Keep reading available when writes are unsafe. Recovery runs before scanning or new mutations.

**Acceptance**

1. Exercise empty, populated, already versioned, nested and invalid roots in temporary directories. Preserve existing notes and pre-existing history. An ancestor repository must stay untouched. Reopening on a different root rejects an old window's request.
2. Submit the same committed operation after losing the reply, then reuse its ID with changed arguments. Observe one durable effect and a rejection respectively. A blocked record path, stale revision, failed validation or unconfirmed deletion causes no partial edit.
3. Interrupt a multi-path operation after the first replacement and after the branch advances. Restart with and without an intervening external edit. Assert bytes, branch, index, history, undo state and conflict reporting. Test ambiguous undo, interrupted group undo and redo with unrelated later edits.
4. From a clean checkout, documented commands build and run the offline browser path and automated checks against disposable workspaces without credentials.

## Plan

- [x] Bootstrap locked dependencies, shared types, the VM service, bundled UI and automated test harness.
- [x] Implement root validation, initial versions, session binding, action dispatch and reconnect.
- [x] Implement durable writes, recovery, change records, notifications, selective undo and redo.
- [x] Exercise the end-to-end note path and failure cases with real Git and browser tests.
- [x] Publish tested commands in README, AGENTS and operations. Use af-architecture to create and validate C4 views and document the implemented data model from actual file formats and schemas.
- [x] Run project checks, review against this spec, fix issues and record the Outcome.

## Log

The [design](../docs/architecture/design.md#one-git-repository) proposes a Git implementation. Verify it on disposable repositories before relying on it for unattended work.

- Pinned Node 26.13.0 with native TypeScript stripping and bundled React. The exact version simplifies reproduction and requires updating the runtime with its dependencies.
- Serial synchronous publication avoids interleaved writes. It can delay other requests during a large change. The worker task measures that cost.
- Store operation metadata in pretty JSON in Markdown files with Git as the source of before and after bytes. First-parent history avoids duplicate rows on merge. An external merge is shown as a combined change.
- Use session-specific window references and rebind on a matching root after reconnect. A service restart invalidates outstanding window commands and confirmation tokens.
- The initial check-ignore invocation rejected literal pathspecs. Restrict that option to Git commands that support it. Chromium confirmed creation, save, undo and restart with a conflicting disconnected draft.
- Independent review found unsafe undo matching, nested Git roots, missed changes during an index lock and leftover implicit parents. Fixed all four with regressions. Reversal now verifies retained spans and removes implicitly created folders only while empty.
- bk check, npm test (24 passing) and npm run build passed. Covered disposable roots, blocked records, lost replies, four interrupted-write permutations, a full clone, staged files, interrupted group undo, window acknowledgments and Chromium. A clean git archive also passed offline npm ci from cache, 23 tests and a startup smoke before the final implicit-parent regression. LikeC4 validated and exported four views. Browser ran inside the VM.
