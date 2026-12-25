---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-25
---
# Save note edits to disk and record five-minute versions in Git

## Summary

A pause to think currently adds another Git commit and another entry to Change history. Save the Markdown file frequently, then record a version every five minutes and at the end of editing. If Space stops early, recover the last saved text and record the missing version once.

## Decisions

- Save after about a second of quiet so other tools can read the latest text.
- Keep one visible entry per Git version of typed text. Skip intervals with no net change.
- Finish the edit when leaving the note, switching to reading mode or closing the edited tab. A brief change of focus only saves the file.
- Keep work by the writer, Codex and other editors separate so each can be reviewed and undone.
- Preserve existing history and keep new versions available after copying or cloning the workspace.
- Recover saved work on restart and surface conflicts before replacing any other changes.

## Outcome

Space writes the file after one second of quiet or about two seconds of typing. It records changed text every five minutes and at the end of editing. Each version has one Git commit and one history entry. Recovery uses a local copy of the pending text. Finish edits before cloning.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Use the [agreed behavior](n2vc-save-note-edits-to-disk-and-record-five/product.md), [sketch](n2vc-save-note-edits-to-disk-and-record-five/mockup.html) and [research](n2vc-save-note-edits-to-disk-and-record-five/research.md). Coordinate with [f5uq](f5uq-keep-routine-note-saves-quiet-and-make.md) for feedback and [8mh3](8mh3-inspect-and-restore-note-versions-from.md) for restore. The two save paths and recovery must ship together. Neither new restore controls nor a redesign of history is required for this task.

### Disk writes and versions

```mermaid
flowchart LR
  Editor[Shared editor draft] -->|Pause or flush| Service[Workspace service]
  Service -->|Recoverable write| File[Current Markdown file]
  Service --> Pending[Local pending edit]
  File --> Readers[Other windows, search and views]
  Pending -->|Five minutes, finish or recovery| Publish[Publish version]
  Publish --> Git[Git commit]
  Git --> History[Change history and undo]
```

- Split the browser's ordinary body writes from the committed `save` action in [the API](../shared/api.ts), [the browser](../client/window.ts) and [the service](../server/workspace.ts). Keep the existing committed result for immediate actions and agents. Only a browser editing an existing note may use deferred publication. Validate paths and base revisions for every write. Do not give Codex or a custom view a way to bypass immediate history.
- Write after 1 second of quiet and bound the wait under sustained typing (target 2 seconds). Flush on blur and Ctrl/Cmd+S. These alone do not request a version. Use the existing shared draft, preserve line endings, editor undo and pending heading validation. Return the actual disk revision after a durable write. Refresh other windows, search, tasks, links and views before the commit. Preserve newer keystrokes while a write is in flight.
- The service starts a five-minute timer on the first accepted write to a note. Later writes do not reset it. Publish the latest accepted text at each deadline while writing continues, even if the browser disconnects. Stop after a clean interval. Drain pending edits on clean shutdown. Browser termination cannot guarantee delivery of unsent text.
- On navigation away, switching documents, closing the edited Space tab, entering reading mode or opening history in place, flush and finish the edit. Request publication even when the editor already matches disk. Bind finish to the current pending edit so a stale request cannot finish another writer’s work. If publication fails on exit, keep the note open, retain recovery data, show Retry and block changes that depend on this version.
- Compare against the last committed content. Discard a pending edit with no net change. Serialize timers and finish requests so simultaneous triggers produce one ordinary `You` change with a stable operation ID, full before/after details and selective undo/redo. Each version must be visible once in both All notes and the note filter, including after a full clone. Preserve old records without rewriting them.

### Isolation and recovery

- Extend [the store](../server/store.ts) with a protected, workspace-local record per pending note under the excluded `.space/pending/` directory. Persist enough information to recover the prior and latest accepted bytes, expected disk revision, branch, committed file identity, writer, deadline and operation identity. Stage recovery data before replacing live bytes. Atomically replace and flush the file and recovery state before acknowledging. Bound the local data to current recovery needs. Keep it out of Git, agent tools, indexing and the file tree.
- Reconcile lost replies by write identity and expected revision. The browser currently looks up an operation in history, which cannot prove a disk-only save. Reject stale or reused requests with changed arguments. Never replay a superseded write over a later edit. Distinguish an unsent draft, a disk failure and a pending Git failure. Preserve evidence and offer retry or comparison as appropriate.
- Account for both `observe` and the pre-write capture in `commit`. Publish the verified pending bytes against the previous committed file without rewriting the live file or recording it as external. A failed publication must leave the acknowledged disk version intact. Capture real external edits separately, including pre-existing changes before the first write. A subsequent external replacement or deletion must not erase the accepted text. Preserve both versions, publish in order when safe, otherwise report a recoverable conflict. Never silently adopt another writer's bytes.
- Finish pending text before a different window takes over or any independent mutation touches the same note, including Codex, task actions, undo, restore, deletion and indirect link repairs. Recheck revisions at execution. Keep creation, synchronized H1 renames with their link repairs and other deliberate operations immediately reversible. Unrelated commits must not include pending files or end an edit. Preserve staging and branch checks.
- Reuse the [journal and publication checks](../docs/architecture/design.md#saving-and-recovery). Recover interrupted Git publication first, then reconcile pending edits before normal observation, indexing and writes. Detect an already published operation even after a crash before cleanup. On ambiguity retain the evidence, warn and block unsafe writes. A Git clone contains published versions only. Document how to finish pending work before transfer.

### Acceptance

Use fake time, disposable workspaces and simulated agents. Exercise the 10:00–10:07 example in the brief, five consecutive changed intervals with exactly five commits when the last text is on disk at minute 25, a short edit ending early, a clean interval, a complete revert, Ctrl/Cmd+S and a timer racing with exit. Close an already flushed note and verify one final version if publication is pending. A new sentence arriving after a deadline needs its own final version. Inspect disk, Git log, both timeline scopes, undo and redo. Prove a search or second window sees text before Git publication.

Inject interruption during a disk replacement, after acknowledgement, during Git publication and before cleanup. Restart twice. Check lost replies, offline conflicts, shared tabs, concurrent writers, external replacement/deletion, unrelated staging, blocked Git, a heading rename and a Codex change to the same note. Verify byte preservation, authorship, replay, clone and no extra external entries. Keep the default suite deterministic.

Update [notes](../docs/product/notes.md), [history](../docs/product/history.md), [workspace](../docs/product/workspace.md), [design](../docs/architecture/design.md), [data model](../docs/architecture/data-model.md), [decisions](../docs/architecture/decisions.md), [operations](../docs/operations/README.md) and the [quick start](../README.md). Check the API and agent guides for accuracy. Update the LikeC4 model and regenerate affected diagrams through af-architecture if needed. No pruning, squashing, configurable cadence or changes to chat persistence.

## Plan

- [x] Implement recoverable, revision-checked disk writes and timed Git publication.
- [x] Wire browser save, finish, reconnect, index updates and shutdown.
- [x] Exercise deadlines, competing changes, recovery, undo and clone.
- [x] Update architecture and operations, run checks and address independent review.

## Log

- Deliver the three tasks together for one local rollout. Target the current format only. Retain the workspace files and Git history.
- Use the service clock and workspace poll for deadlines. Disconnects leave the schedule intact and a deadline may run one poll late. Keep the latest accepted text locally until publication so an outside replacement can be recorded separately. This costs a second copy of each pending note.
- Independent review reproduced a superseded request overwriting a later revert. Use one sequence counter per live window. After restart, earlier windows can only retrieve an existing receipt. This avoids keeping an unbounded log of individual saves. Verified five Git commits and five selectable versions in both history scopes with a simulated clock.
