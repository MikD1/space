---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-26
---
# Apply agent deletions without a confirmation step

## Summary

Let Codex delete notes, files and folders without pausing for a Delete button in Chat or Search Space. Keep the changes in history so the user can recover anything removed by mistake.

## Decisions

- Apply the same rule to every deletion Codex performs, including patches, view actions and undo or redo.
- Keep confirmation for deletions the user initiates in the interface, including manual undo and redo.
- Leave the item in place if a Git exclusion or the 256 MiB recovery limit would prevent undo. A blocked file prevents deleting its containing folder.
- Codex can still ask a question when a request is unclear.

## Outcome

Chat and Search Space now apply Codex deletions immediately, even in the background. The connection notice explains this. Recover an item with [Change history and Undo](../docs/product/workspace.md#deletion-and-recovery). Manual deletions still show a preview. Space checks whether Git exclusions or the file size would block recovery before Codex deletes anything. [s38c](s38c-handle-undo-limits-for-large-files-and.md) covers those limits for manual actions and existing history.

Independent review passed after the fixes below. All 301 offline tests passed with `bk check && npm test && npm run build`. LikeC4 validation and export passed. No authenticated model calls.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

An active Codex assignment can delete a note, binary file, empty folder or folder with contents in Chat or Search Space without a separate approval or an open browser. Return the ordinary change receipt, including in a batch. Keep path, link, revision, attempt and replay checks. Preserve Undo in Change history after reload, including file bytes and nested folders. Leave direct user deletions, their previews and their confirmation tokens intact. Remove obsolete agent approval controls and messages. Update the product, tools, operations and architecture guides.

## Plan

- [x] Apply agent deletions through the regular versioned write path and remove the assignment approval flow.
- [x] Cover immediate deletion, recovery, cancellation and manual confirmations in service and browser tests.
- [x] Align the documentation and regenerate the architecture diagrams.
- [x] Reject queued deletions during questions and check that Git can restore deleted items.
- [x] Run the project checks and resolve independent review findings.

## Log

- Use the initiator of an operation to decide whether to preview a deletion. A manual redo of a Codex deletion still needs confirmation. A Codex deletion can finish with the browser closed, so users may first notice a mistake when they review the change.
- A Search Space browser test recovered a deleted folder from Change history after reload, including the original note and binary contents. A service test also recovered the latest accepted editor text and an empty subfolder after restart.
- Independent review found a batch could delete a note during a concurrent clarification. The regression test failed before the fix. Each queued item and delayed view invocation now rechecks whether the assignment is waiting. The check runs before dispatch so an already committed edit keeps its receipt.
- Reproduced two existing undo failures with a file one byte over 256 MiB and a tracked binary newly matched by `.gitignore`. Both remained intact after adding the agent deletion checks. Broader support for manual operations and previous versions belongs to [s38c](s38c-handle-undo-limits-for-large-files-and.md).
- In a separate disposable workspace, the offline CLI fixture deleted an empty folder and a binary file with Cyrillic names through the private tools without a browser. Group undo in a fresh local Git clone restored the directory and exact file bytes.
