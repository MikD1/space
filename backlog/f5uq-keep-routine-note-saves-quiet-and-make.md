---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-25
---
# Keep routine note saves quiet and make failures visible

## Summary

Writing slowly can keep an Undo notice on screen and make the editor alternate between Saved and Unsaved. Let people write without that distraction. Give them a clear way to protect their draft when a save fails.

## Decisions

- Remove the note editor’s Save button and routine save labels. Keep Ctrl+S and Cmd+S for immediate saving.
- Successful text saves stay silent, including when leaving the editor. They leave any other notification and its Undo action intact.
- Keep feedback for deliberate actions such as renaming a file, moving a folder or completing a task. Keep Codex review and undo available.
- Show unresolved problems until the text is safe or the writer explicitly resolves the conflict. Keep the draft available for retry.

## Outcome

The editor saves silently. Ctrl/Cmd+S still writes immediately. Deliberate actions keep their Undo notice. A failed write keeps the editor open with Retry or Compare, and a delayed Git version has its own warning.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

See [writing without interruption](n2vc-save-note-edits-to-disk-and-record-five/product.md#write-without-interruption) and the [Writing and Save failed previews](n2vc-save-note-edits-to-disk-and-record-five/mockup.html). Can ship independently of [n2vc](n2vc-save-note-edits-to-disk-and-record-five.md), which owns the new Git cadence and its failure states.

- In [the note toolbar](../client/main.tsx) remove only the note Save control and routine status. Keep the path and read/edit toggle stable at narrow and wide widths. Preserve the shortcut, editor undo, flush on blur, navigation safety and browser unload warning. Keep Save view and the conflict dialog’s Save draft over disk action.
- In [the window](../client/window.ts), silence ordinary body writes regardless of trigger, including explicit flushes and automatic publication. Avoid resetting an existing notice, its expiry or its Undo target. Decide by the actual operation. A new note and a heading-driven move can also use `save`. Keep their feedback and the existing behavior for uploads, task changes, moves, deletions, explicit undo/redo and agent notifications.
- Preserve the draft on failure. Show a persistent accessible warning with Retry for a failed write, connection guidance while offline and Compare on conflict. Reconcile on reconnect before retrying. Do not lose the warning to an unrelated action, clear it prematurely on typing, duplicate it or move focus on each attempt. A failed flush must not silently close a dirty tab. Handle conflicts using the existing choices and protections.

Check in Chromium with a disposable note. Type characters more than a second apart, then a burst. Exercise shortcut, blur, heading validation, navigation and close. Confirm disk contents independently of removed labels. Verify no routine notice or live announcement, an earlier action’s Undo remains usable, and rename and task actions still have feedback. Test loss of connection, reconnect, failed save, retry, conflict, duplicate tabs, keyboard and narrow layout. Replace waits on Saved or clicks on the note Save button throughout browser and release tests with observable outcomes.

Update the [quick start](../README.md), [note guide](../docs/product/notes.md#save-and-resolve-conflicts), [history guide](../docs/product/history.md) and [editor contract](../docs/architecture/design.md#editing-and-reading-markdown). No new notification settings, storage changes or prototype edits.

## Plan

- [x] Remove routine editor feedback and retain actionable failures.
- [x] Exercise quiet saves, recovery and existing actions in the browser.
- [x] Update guides, complete checks and address independent review.

## Log

- Deliver the three tasks together for one local rollout. Target the current format only. Retain the workspace files and Git history.
- Keep write errors and version errors distinct. Retrying publication must leave the saved file intact. This adds one more failure state for the editor to track.
- Independent review found a lost click during blur and a period where an old editor still accepted typing during tab persistence. Apply Undo through the save queue and render the new tab before waiting for its local snapshot. Verify the last pending request even if editor Undo returned to the original text.
