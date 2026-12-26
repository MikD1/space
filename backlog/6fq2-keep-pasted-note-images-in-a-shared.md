---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-26
---
# Keep pasted note images in a shared hidden folder

## Summary

Keep the file tree tidy when someone pastes a screenshot or drops a new image into a note. Save these images together inside the hidden workspace folder and link to them with ordinary relative Markdown paths. Check how a large collection affects browsing and scanning.

## Decisions

- Use the existing **Show .space folder** setting to reach the original images.
- Group new images by the month of insertion to keep individual folders easy to browse.
- Reuse files dragged from **Files** in place. Leave existing notes and images alone.
- Keep original bytes and Git history. Removing a link leaves the image available for other notes.
- Leave out attachment browsing, export, automatic cleanup and migration.

## Outcome

New editor images go to `.space/attachments/YYYY-MM/` and notes use relative Markdown links. Monthly folders kept browsing responsive in a 10,000-image trial. Background scans still visit every file. Space numbers duplicate names at write time, including rapid pastes. Existing files and generated chat images keep their locations. See the [image guide](../docs/product/notes.md#attachments-and-images).

Independent review passed after a fix for long filenames. The final `bk check && npm test && npm run build` passed all 296 offline tests after one [known intermittent timeout](gm3j-investigate-an-intermittent-change.md) in an earlier run. No authenticated model calls or new follow-up tasks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Follow the [product brief](6fq2-keep-pasted-note-images-in-a-shared/product.md). Save new images pasted or dropped from the host into `.space/attachments/YYYY-MM/` using the browser's local month of insertion. Create folders on demand, preserve original bytes, handle name collisions without overwriting and emit standard relative Markdown. Keep existing paths when dragging from Files. Support nested notes, moves, reading after reload, undo and reusing a hidden image via **Show .space folder**.

Allow the view attachment query to read supported images in this subtree only with a matching reference in an ordinary note. Preserve all other restrictions, including hidden source folders. Keep Git tracking, deletion confirmation and existing behavior for Codex-generated images. Update product guides, design, storage and SDK documentation. Compare the cost of scanning large flat and monthly folders using disposable local fixtures. No other UI, migration or cleanup.

## Plan

- [x] Compare flat and monthly folders in a disposable workspace.
- [x] Route new editor images and verify reuse, visibility and link repair in the browser.
- [x] Preserve access to referenced images in views with focused API tests.
- [x] Update documentation and run the project checks.
- [x] Resolve independent review findings and report the result.

## Log

- Use monthly subfolders so browsing one month does not expand all previous years. The folder name uses the browser calendar like other dates in Space. Very large imports in one month can still create a long list.
- Five quick clipboard events reused the browser's stale file list and only the first upload succeeded. The editor now asks the service to number collisions during the write and uses the returned path. Callers that need an exact name still get an error on conflict.
- Independent review caught a valid 255-byte name failing on its second upload. The service now shortens the stem by whole Unicode code points to make room for the number. The regression test failed before the fix and passed afterward. Re-review found no remaining issues.
- A disposable browser check verified a shared image with a Cyrillic name in a custom view and after a full Git clone. Replaying the same upload returned the same path. The deletion preview listed both referring notes and undo restored the image.
- One full run hit the [known Change history timeout](gm3j-investigate-an-intermittent-change.md) at `test/release-work.test.ts:145` after group redo. The scenario passed in both previous runs and on an isolated retry. The scenario and its timeout are unchanged.
- Measured 10,000 tiny PNG copies in disposable ext4 workspaces on this VM. With a warm cache, median of 11 unchanged `Store.observe()` calls was 28.2 ms flat and 29.7 ms across 50 months. Both traversed every file. After showing and opening `.space`, expanding `attachments` in headless Chromium took 653 ms for 10,000 rows or 33 ms for 50 month rows. Expanding one 200-file month took another 32 ms. Times are medians of three clicks per folder through the second animation frame. These measure tree navigation, not image decoding or Git growth.
