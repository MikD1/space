# Change history

Open **Change history** from the toolbar or [Search Space](search.md). **All notes** shows workspace changes, including file and folder creation, edits, moves, renames and deletions. Choose a note to narrow the timeline. **Back** returns to the previous document in the tab.

## Inspect a change

Expand an entry to see its time, origin, affected paths and changed lines. A move includes related link repairs. **Previous version** and **Saved version** show available text before and after the edit. For Markdown, **Compare with current** compares the previous version with the current file on disk, or the saved version for a new file. Binary files show their size.

Space records changes automatically in the [workspace Git repository](../architecture/design.md#one-git-repository). Each Space edit records the action and the details needed for undo. Space also captures the versions it observes from other editors. Intermediate edits can be missed. Tab snapshots and automatic transcript saves stay out of this timeline. [Chat history](codex.md#chat-history) also travels in Git.

## Applying and undoing edits

Codex edits normally take effect immediately. Space records each edit, keeps the information needed to undo it and makes the result available for review even after interruption. If Space cannot do that, it withholds the edit. Only you can [confirm a deletion](workspace.md#deletion-and-recovery).

| Where you asked | Where to review |
| --- | --- |
| Chat | The conversation shows a change card. Expand **View changes** for a group. Edits marked as unsolicited show their details immediately. |
| Chat while the conversation is hidden | A notification offers **Open in Chat**. The card stays in the original conversation. |
| Search Space | A notification shows the affected files. Expand a change to inspect the text or open the note. |

Cards and notifications reflect completed operations, even if Codex stops before replying. Reopen the conversation or **Change history** after a disconnect. Reading a file, navigating and changing temporary filters leave this history unchanged.

## Undo one change or a group

**Undo** and **Redo** share the same state in Chat, notifications and history. Undoing a task completion can keep a due date you changed afterwards. If Space cannot safely identify the original text, it preserves the current content and marks the change **Kept**. A folder with unrelated files also stays in place.

For example, Codex moves three files and edits two notes. Undo one move, then choose **Undo all** for the remaining changes. **Redo 4** reapplies only those four, even after reopening Space. The first move stays undone. When a note filter hides part of an assignment, switch to **All notes** for the group controls.

[Space overview](README.md) · [Recovery and backups](../operations/README.md#monitoring-and-recovery)
