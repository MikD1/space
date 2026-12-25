---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-25
---
# Inspect and restore note versions from Change history

## Summary

Let someone go back to an earlier draft of a note from Space. Open the note’s history, check the text and restore it as a new version while retaining the version it replaced.

## Decisions

- Open Change history for a particular note directly from Files. Keep the workspace timeline and note filter.
- Offer the full text and a comparison with the current note so the writer can also recover one passage by copying it.
- Show which note and version will be restored before replacing text. Leave the current version available for recovery.
- Keep Undo for reversing a particular action. Restoring a version brings back the whole selected text.
- Protect work added after the preview. Require a fresh comparison if the current note changes.

## Outcome

Files now opens a note’s history. Compare either side of a change, copy a passage or restore the whole text as a new version. Restore keeps the current filename and location. Resolve any draft conflict in a connected window before restoring. Recovery of other file types stays in [sbgw](sbgw-review-and-compare-revisions-beyond.md).

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Use [the history scenario](n2vc-save-note-edits-to-disk-and-record-five/product.md#find-an-earlier-version) and [Restore version sketch](n2vc-save-note-edits-to-disk-and-record-five/mockup.html). Works with existing committed versions. Coordinate with [n2vc](n2vc-save-note-edits-to-disk-and-record-five.md) so pending edits publish before restore. Use the existing history and mutation pipeline.

- Add a note action in [Files](../client/files.tsx) that opens [Change history](../client/history.tsx) scoped to that note. Preserve Back, All notes and keyboard access. Make the equivalent history navigation available through the existing window command. Show every recorded writing version. Keep Previous version, Saved version and Compare with current. Let the writer inspect and select text, compare the selected version with disk, see its time and target, and choose Restore version. Do not offer a write for identical content.
- Resolve a recorded version by change ID, affected file and before/after side on the service. Verify readable Markdown, the current identity across moves and the live revision at confirmation. Use an existing supported API equivalent or a validated action with operation ID and replay protection. Enforce the same actor, path, conflict, review and undo rules for browser and Codex. Never accept arbitrary Git references or execute preview content.
- Finish current work safely first. Cancel, unavailable history, ambiguous identity, a deleted or replaced file, a stale preview or a conflicting draft must leave the live note intact. Explain how to review the current state. Restore only the selected note's text. Keep its current filename, folder and other files intact, including when a historical heading differs from the current filename. Record one new immediate, reversible edit, preserve later versions and refresh open tabs and derived data. No branch reset or history rewrite.
- Verify old and new records, a moved note, an occupied old name, a stale preview, cancellation, replay, restart, comparison and undo/redo. Reproduce the sketch with five versions, restore the 10:10 text, then return to 10:25. Both choices must survive reload and a full clone. Use disposable workspaces and simulated agents.

Update the [history](../docs/product/history.md), [workspace](../docs/product/workspace.md), [design](../docs/architecture/design.md) and [tools](../docs/architecture/tools.md) guides and any affected action guidance, skills and record schema documentation. Keep [other file types](sbgw-review-and-compare-revisions-beyond.md), [workspace rollback](c2a3-explore-restoring-a-whole-workspace.md), resurrection of deleted notes and automatic retention rules out of scope.

## Plan

- [x] Add a revision-checked restore action and note history navigation.
- [x] Preview and restore versions from the timeline.
- [x] Check restoration, cancellation, stale input and identity across moves.
- [x] Update guides, complete checks and address independent review.

## Log

- Deliver the three tasks together for one local rollout. Target the current format only. Retain the workspace files and Git history.
- Resolve the chosen side of a recorded change on the server and keep the current path. A delete or an uncertain move can prevent automatic restore, so the preview keeps the text available for copying.
- Independent review found a reused name after Undo creation and a restore during a draft conflict. Check the effect of Undo and Redo on file identity and reject restores while any connected window reports an unresolved draft. This can delay restore until a writer finishes saving. Verified with disposable notes, a simulated Codex assignment and a full clone.
