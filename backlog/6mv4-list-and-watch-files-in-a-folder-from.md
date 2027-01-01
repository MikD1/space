---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2027-01-01
---
# List and watch files in a folder from custom views

## Summary

Let a custom view use a [folder of files](6mv4-list-and-watch-files-in-a-folder-from/product.md) as a live collection. Drop a photo into a trip folder and see it appear in the open gallery. Removing it takes it out of the gallery. No one needs to maintain a table or ask Codex to rebuild the list.

## Decisions

- Include files of every type so document lists and mixed collections can use the same feature.
- Let the view choose whether to include subfolders and how to filter, sort and display the results.
- Return file details first. A gallery can load just the photos on the current page.
- Follow changes to the chosen folder, including moves and undo. Keep temporary and private files out of the list.
- Provide a working gallery example for view authors. Keep the built-in catalog unchanged.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Implement the [collection scenarios](6mv4-list-and-watch-files-in-a-folder-from/product.md) in the current [View SDK](../sdk/README.md#watch-data).

```mermaid
flowchart LR
    View[Custom view] -->|Folder and depth| SDK[View SDK]
    SDK -->|Validated query| Host[Space browser]
    Host <-->|Scoped metadata| Service[Workspace service]
    Service -->|Workspace changes| Host
    Host -->|Affected queries| SDK
    SDK -->|Current items and errors| View
    View -->|Displayed image paths| Covers[Existing cover helper]
```

### List files

- Add one-off `Space.files.list({folder, recursive})` and tracked `data.files.list` inside `Space.watch`. Match `notes.list` defaults of `folder: ''` and `recursive: true`. Match literal path segments. With `recursive: false`, include direct files only. Return all matches once, ordered by workspace-relative path.
- Return `{items, errors}`. Each item has `path`, `name` including extension, `extension` (lowercase final suffix without the dot, empty if absent), `type`, `size` in bytes and `mtimeMs` in Unix milliseconds. Derive `type` from the filename using Space's existing image, PDF, note and CSV rules. Use `other` for all remaining files, including extensionless ones. Do not infer the photo capture date.
- Use a validated, read-only folder query through the isolated bridge. Collect metadata without reading or hashing file bodies for this query. Keep the workspace inventory in the host. Preserve the existing `sources`, `attachment` and Codex `enumerate` contracts. Check agent action discovery if adding a catalog entry.
- Restrict requests, results, errors and notifications to ordinary workspace files. Exclude saved views, root `Incoming/`, root `.space/`, Git internals, symlinks, hard links and unsafe paths. Preserve nested `Trips/Incoming/` and existing exact-path image access to `.space/attachments/`. Reject unavailable or invalid source folders. For a partial listing, report each failed entry as `{path, message}` alongside readable siblings. Avoid leaking host paths.

### Follow changes

Track validated folder and depth before the read resolves. Use the [host update path](../client/view-updates.ts) and [watch cache](../sdk/watch.ts) to invalidate affected queries on changes to membership, content, size, modification time or availability. Include metadata changes even when content revisions match. Handle an initially missing source, superseded loads, reconnect, stop and frame closure. Keep unrelated queries and unchanged image reads cached. Use `settings.folder` for source repair on moves.

### Verify and document

1. Add a runnable gallery under `sdk/recipes/` using supported image types and `Space.ui.cover` for the displayed page. Keep all pages reachable, handle the last page shrinking and give an accessible fallback for broken or oversized images. Distinguish an empty gallery from incomplete or failed reads.
2. Test in disposable workspaces with mixed file types, namesakes, nested and similarly prefixed folders, excluded files and missing sources. Exercise both depths, external changes, source and file moves, replacement, deletion, Undo, Redo and reconnect. Verify selective reads, no stale rendering and no edits or history entries from viewing.
3. Update the [SDK](../sdk/README.md), [views guide](../docs/product/views.md), [gallery guide](../docs/product/knowledge.md#choose-photos-for-a-gallery) and [technical design](../docs/architecture/design.md#view-updates). Align agent tools and skills guidance with any exposed actions. No changes to storage or deployment are expected.

Exclude new file content or navigation permissions, automatic agent runs, a thumbnail service and a built-in gallery.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
