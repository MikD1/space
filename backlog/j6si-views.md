---
status: done  # todo | done | dropped
priority: p1  # p1 (high) | p2 | p3 (low)
created: 2026-12-21
---
# Build and save interactive custom views

## Summary

Create a task overview or a bookshelf that reads live notes and works offline. Save several versions with different filters and change their shared layout once. Opening a view must never change workspace content.

## Decisions

- People can write a view with plain HTML, CSS and JavaScript. The bundled Space controls are optional.
- Each saved view has its own settings. Removing it leaves its source notes and shared code intact.
- Space accepts an edit only from an explicit interaction or a specific action requested by Codex.

## Outcome

Added temporary and portable custom views, independent settings and shared source updates with undo. The offline SDK includes a task overview and bookshelf, API 1, authoring and review skills. Each activation gets a fresh opaque frame. Space binds one named operation to current input or an active assignment. The next task supplies the live assignment driver.

---

# Agent notes

## Spec

**Prerequisites** — [asds](asds-search-tasks.md) integrated. Extend the existing catalog and saved-view format. Exercise the assignment invocation contract through a test client until [tqap](tqap-codex.md) connects Codex.

**Delivery**

- Support [temporary and saved views](../docs/architecture/design.md#saving-and-checking-a-view) in ordinary tabs. Open user-authored implementations and temporary sources through Space actions. Label unsaved work, offer Save view and persist the first settings file and source files in one reversible change. Keep live selection and filters per instance. Restore saved views on restart.
- Follow the [shared code rules](../docs/architecture/design.md#shared-code-and-independent-settings). Resolve a stable implementation ID under `.space/views/`, version the API and keep portable settings in `*.view.md`. Track affected variants on code changes. Undo shared changes together while preserving later settings and code still in use.
- Implement the [isolated runtime](../docs/architecture/design.md#view-runtime-and-space-api) with a per-instance channel, opaque sandbox origin, restrictive resource policy and host-mediated local assets, reads, referenced attachments and subscriptions. Keep service access, credentials, mutation authority and confirmation UI outside view code. Revoke channels, pending calls and subscriptions on close or replacement.
- Publish state, selection, filter and named action schemas for standard and custom controls. Bind one specific action and arguments to trusted input or a current assignment invocation. Reject forged, repeated, stale or passive writes, including attempts to start an assignment. Return the committed outcome or an error. Reconcile all affected tabs after edits, external changes or undo.
- Ship the [local SDK](../docs/architecture/design.md#optional-space-ui-sdk-and-codex-skills), reference, theme, icons, accessible basic and workspace controls, authoring and review skills and two runnable examples outside the user's folder. Include a shared-controls [task overview](../docs/product/README.md#custom-task-overview) and a custom bookshelf. Support rendering without SDK components or a build server.

**Acceptance**

1. In a real browser, open a saved view from a copied workspace with no internet or Codex. Check missing, invalid and incompatible implementations, readable settings and sources, and recovery options. Ordinary Markdown, indexing and history previews never execute view code.
2. Run the six [view checks](../docs/architecture/design.md#saving-and-checking-a-view). In particular, completing a task displayed twice changes one checkbox and offers one undo. A shared bookshelf change affects both variants, keeps filters independent and falls back to a valid sort after undo.
3. Verify that opening, restoring, refreshing, timers, synthetic events and stale instances leave files and history untouched. Verify denied direct network and application access. A real click, keyboard action or completed drag authorizes exactly its intended operation. A deletion still waits for the user.
4. Save, move and delete variants. A deleted custom variant stays temporary while open. Undoing first creation preserves implementation files needed by a later variant. Check keyboard navigation, empty data and narrow screens.

## Plan

- [x] Extend temporary and saved view lifecycles, sharing, references and recovery.
- [x] Implement the isolated runtime, channel lifecycle, resource policy and live reads.
- [x] Bind input and assignment invocations to catalog actions and propagate results to every instance.
- [x] Ship the offline SDK, local API reference, skills and both working examples.
- [x] Automate browser isolation, action, undo, portability and usability checks.
- [x] Update architecture, product and operations docs, run checks, review and record the Outcome.

## Log

[Version-specific trust prompts](../docs/architecture/design.md#ideas-for-later-improvements) are deferred. The agreed first release runs shared code on open under the same isolation rules regardless of origin.

- Included the final search worker cleanup from asds in this review because it arrived after integration. The extra commit affects title deduplication and ignored paths. Rerun search regressions with this branch.
- Give the active tab a fresh opaque document and keep published filters and selection on the navigation entry. This revokes inactive bindings. Views must publish any state they want restored. A deleted active variant retains its running frame and last source until closed.
- Put the version in api.md beside the implementation so every variant upgrades together. Unsupported versions show recovery instructions and preserve the original files.
- Independent review found six issues. Revoke pending view confirmations on socket close and instance replacement. Isolate invalid settings during scans, remap live source references, and bind SDK callbacks to their publication to prevent a delayed click hitting a different row. Restore page and scroll after leaving a list and pass the modifier for a new tab.
- Limit published view state to 1 MiB of UTF-8. Summarize tab details beyond a combined 512 KiB budget to keep the window connected. Inspection marks omitted details as truncated. Activating a tab exposes its full current catalog.
- After review, bk check, all 89 tests, npm run build and LikeC4 validation/export passed. Chromium exercised both examples at 320px, duplicate completion, assignment selection and invocation, a pulled script, passive denials, keyboard, drop, expired approvals, page restoration, offline copy, incompatible code and shared undo. One concurrent SDK image test timed out during bundle replacement and passed in isolation and the full run. No authenticated calls.
