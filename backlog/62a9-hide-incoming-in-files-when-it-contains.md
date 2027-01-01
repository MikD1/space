---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2027-01-02
---
# Hide Incoming in Files when it contains no files

## Summary

Keep the Files panel clear when there are no temporary inputs. Show the root `Incoming/` folder as soon as it contains a file at any depth and hide it again when the last file leaves. Keep the folder available on disk.

## Decisions

- Show the root Incoming folder only when it holds at least one file. Empty subfolders alone do not count.
- Refresh the tree automatically as files arrive or leave, keeping previews and the Temporary label for visible inputs.
- Preserve the on-disk folder, its Git exclusion, conflict warnings and cleanup rules. Other folders keep their usual behavior.

## Outcome

[Files](../docs/product/workspace.md#temporary-files-in-incoming) hides the root Incoming folder when only empty directories remain. The next file brings it back collapsed. Folder commands follow the same rule. A conflicting root file and its warning remain visible.

All 502 offline tests passed, including live browser updates. Backlog validation and the build passed. Independent review found no issues. No follow-up tasks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Filter the Files panel using the existing workspace tree. Keep the empty state, folder controls and selection consistent when the last input disappears. Preserve ordinary nested namesakes, a conflicting root file and warnings. Test live changes at the root and inside subfolders. Update the workspace guide and any instructions that assume the folder is always visible. No changes to storage, script files or processing.

## Plan

- [x] Update Files and folder controls to reflect the presence of temporary files.
- [x] Cover empty, populated and cleared folders in browser tests.
- [x] Align the workspace guide and related instructions.
- [x] Run project checks and get an independent review.

## Log

- Count files recursively because cleanup can leave empty batch folders behind. Those folders stay available on disk even while the tree hides them.
- Use the full snapshot for name checks and agent inventory. The panel and window commands share the visibility rule so a hidden folder cannot be selected. Forget its selection and expansion when the last file leaves. The next batch starts collapsed.
- The new visibility test reproduced the old behavior before the change. All 26 focused browser and command tests passed after the change.
