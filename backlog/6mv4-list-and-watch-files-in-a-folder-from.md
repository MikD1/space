---
status: done  # todo | done | dropped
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
- Open a selected attachment in the same viewer as Files so readers can return to the collection with Back.
- Follow changes to the chosen folder, including moves and undo. Keep temporary and private files out of the list.
- Provide a working gallery example for view authors. Keep the built-in catalog unchanged.

## Outcome

Custom views can [list and watch files](../sdk/README.md#files-in-a-folder) in ordinary folders and open individual attachments through the existing Space viewer. The [gallery example](../sdk/recipes/gallery/view.js) loads eight covers at a time and highlights the selected photo on return. The built-in catalog is unchanged.

In a disposable workspace, a gallery with 2,001 small GIFs made one list request and eight image reads. Adding one more file refreshed the list without rereading covers. The SDK guide's mixed list opened a note, CSV table, PDF, text file and binary file details. These checks cover browsing behavior and request counts. They do not measure memory use with large originals.

The backlog check, all 470 offline tests, the build and LikeC4 validation passed. Independent review verified fixes for malformed filenames and accessible cover errors. No authenticated model calls were made. No follow-up tasks were needed.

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

### Open an attachment

Extend the existing published `open` action with a plain `{path}` for attachments. Navigate through the host's normal file viewer for images, PDFs, text and binary file details. Preserve Back, modified clicks, exact Codex invocations and the existing note and CSV checks. Reject selections, revision arguments and protected targets for attachment opens. Keep preview content in the host. Exercise these steps from the gallery and a mixed collection.

### Verify and document

1. Add a runnable gallery under `sdk/recipes/` using supported image types and `Space.ui.cover` for the displayed page. Keep all pages reachable, handle the last page shrinking and give an accessible fallback for broken or oversized images. Distinguish an empty gallery from incomplete or failed reads.
2. Test in disposable workspaces with mixed file types, namesakes, nested and similarly prefixed folders, excluded files and missing sources. Exercise both depths, external changes, source and file moves, replacement, deletion, Undo, Redo and reconnect. Verify selective reads, no stale rendering and no edits or history entries from viewing.
3. Update the [SDK](../sdk/README.md), [views guide](../docs/product/views.md), [gallery guide](../docs/product/knowledge.md#choose-photos-for-a-gallery) and [technical design](../docs/architecture/design.md#view-updates). Align agent tools and skills guidance with any exposed actions. No changes to storage or deployment are expected.

Exclude new file content reads by the frame, automatic agent runs, a thumbnail service and a built-in gallery.

## Plan

- [x] Add scoped file metadata and service tests.
- [x] Track folder queries in the view runtime and SDK.
- [x] Extend the published open action and test navigation.
- [x] Build and verify the working gallery example.
- [x] Update SDK, product, agent and architecture guides.
- [x] Run project checks and independent review, then resolve findings.

## Log

- Reuse the published open action as agreed. Attachment navigation needs a path only. Existing readers apply their size and format limits, so opening a binary file may show only its details.
- Use a scoped metadata read and track modification times in browser snapshots. A timestamp change refreshes the collection even if the image contents are unchanged. Extra metadata increases snapshot size without adding a persistent index.
- Keep the new read available to Codex for ordinary file lists. Batch processing still uses the paged inventory with revisions and progress.
- Load eight covers per page in the example. This bounds concurrent original image loads on each page while keeping all photos reachable.
- Independent review caught a duplicate listing when a malformed filename decoded to the name of a real file. Skip names that cannot be represented in UTF-8 before traversal. Associate cover failures with their buttons so assistive technology announces the error on focus.
