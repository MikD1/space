---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-24
---
# Keep all views in the Views tab with optional files

## Summary

Find every built-in and custom view in one Views tab in Search Space. A view stays available after its last file is deleted. Save any number of named files with different settings, or open the original view without creating a file.

## Decisions

- Show views only in the Views tab of Search Space. Each view has one entry with its original settings.
- Let Codex create a view and its first file together. Users can open a view without a file and save additional files with independent settings.
- Keep the view and its code when removing a file. Use history to restore that file’s settings.
- Keep one title beside Back and Forward. Put Save view at the right end of that row.

## Outcome

The [Views tab](../docs/product/views.md) lists one entry per implementation. Opening a view needs no file. Codex and manual creation save the first file automatically. Further files keep independent filters. Original settings live in the implementation’s `api.md`, so deleting every file still leaves the view available. Save view shares the navigation row with the title.

All 191 tests passed with no skips, including the 18 release checks. The build, backlog check and LikeC4 validation and export passed. Independent review confirmed the four fixes below. Chromium verified the local test service with a fresh workspace. Agent workflows used deterministic substitutes. No authenticated model calls or cross-machine checks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Implement the [agreed view workflow](s2nb-keep-all-views-in-the-views-tab-with/product.md). Cover Tasks, the two bundled examples, custom workspace code and agent-created views. Retain manual authoring, offline access, tab restoration, keyboard navigation, source path repairs, isolated execution and undo. Do not write to the workspace just to browse the list or open an entry.

Check one entry per implementation, filtering, two variants with distinct sources or filters, deletion of both files, recovery after restart and saving again. Keep the product guides, SDK, agent instructions, architecture and operations current. No changes to the historical prototype, published releases or real user workspaces.

## Plan

- [x] Persist and discover view defaults independently of files, with agent and tab support.
- [x] Move view discovery and manual creation to Views and unify navigation actions.
- [x] Cover creation, independent settings and recovery in browser and service tests.
- [x] Update product, SDK, agent, architecture and operations guides.
- [x] Run project checks and release journeys, get independent review, resolve findings and record the outcome.

## Log

Use each implementation ID as the catalog identity. Two files with different settings then share one entry. Different IDs with the same display name must remain distinguishable.

Keep the display name and initial settings in the existing api.md next to the code. This avoids executing JavaScript to build the list. Track structured references in that file during moves so deleting the last variant cannot strand a view at an obsolete path.

Use the current view format throughout, as requested. Verify with disposable data and replace only the developer-designated space-test workspace.

Independent review found four edge cases. Follow recorded source moves for bundled views before their first save. Preserve a background tab’s settings when its file is deleted before activation. Show the installed name for a bundled ID and offer readable metadata and the source note when a definition cannot load. Added browser checks for all four.
