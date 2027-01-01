# Change history

Open [Search Space](search.md) and choose **Change history** in **All** or **Commands**. **All notes** shows workspace changes, including file and folder creation, edits, moves, renames and deletions. Choose a note to narrow the timeline, or open **Note history** from that note’s menu in **Files**. **Back** returns to the previous document in the tab.

## Inspect a change

Expand an entry to see its time, origin, affected paths and changed lines. A move includes related link repairs. **Previous version** and **Saved version** show available text before and after the edit. For Markdown, select either version in the timeline and choose **Compare with current** to see what changed since then. With no selection the comparison starts from the previous text, or the saved text for a new file.

History shows the size of a binary file. If either version exceeds 16 MiB, the entry shows sizes for both available versions. Use **Undo** or **Redo** to recover a whole file.

Space records changes to saved files automatically in the [workspace Git repository](../architecture/design.md#one-git-repository). It captures eligible changes it observes from other editors. Intermediate edits can be missed. Tab snapshots and automatic transcript saves stay out of this timeline. [Chat history](codex.md#chat-history) also travels in Git.

## Recover note text

To recover a phrase, copy it from a version. To replace the entire text, select **Previous version** or **Saved version**, choose **Restore version** and check the note, time and text before confirming. Space adds a new version. You can still return to the text it replaced. The file keeps its current name and location, even when the older heading is different.

Restore applies to existing Markdown notes. Resolve any unsaved drafts in other connected windows first. If the file changed during preview, compare it again. If it was deleted or another note took its place, you can still inspect the historical text. Use **Undo** on a deletion to recover the file itself.

## Applying and undoing edits

[Typing](notes.md#save-and-resolve-conflicts) produces one entry for each recorded version. Ordinary saves are silent. A move, a task update or a heading that renames the note still offers quick undo. Saving text leaves that notification and its timer alone.

Codex edits take effect immediately, including [deletions](workspace.md#deletion-and-recovery). Space records each saved result at its destination, even if a later step fails. [Temporary inputs](workspace.md#temporary-files-in-incoming), private script files and cleanup stay out of the timeline and change cards. Check the reply for what was removed or skipped.

| Where you asked | Where to review |
| --- | --- |
| Chat | The conversation shows a change card. Expand **View changes** for a group. Edits marked as unsolicited show their details immediately. |
| Chat while the conversation is hidden | A notification offers **Open in Chat**. The card stays in the original conversation. |
| Search Space | A notification shows the affected files. Expand a change to inspect the text or open the note. |

Cards and notifications reflect completed operations, even if Codex stops before replying. Reopen the conversation or **Change history** after a disconnect. Reading a file, navigating and changing temporary filters leave this history unchanged.

## Undo one change or a group

**Undo** and **Redo** share the same state in Chat, notifications and history. Undoing a task completion can keep a due date you changed afterwards. If Space cannot safely identify the original text, it preserves the current content and marks the change **Kept**. A folder with unrelated files also stays in place.

Undoing a creation removes the unchanged file. Undoing a replacement brings back the previous contents at the same path. Space follows verified moves and marks the change **Kept** if a later edit or a reused name makes reversal unsafe. **Redo** restores the saved version from Git. These actions work for files larger than 256 MiB, even after a script ends or the inputs are gone. Cleanup of temporary inputs is permanent.

For a [CSV file](workspace.md#edit-csv-files), undo restores the exact earlier file if it is still current. After other changes, Space can reverse a value edit when the affected records remain unique, intact and in the same positions under the same header. If the records are ambiguous or a structural edit would overwrite later work, the entry becomes **Kept**.

For example, Codex moves three files and edits two notes. Undo one move, then choose **Undo all** for the remaining changes. **Redo 4** reapplies only those four, even after reopening Space. The first move stays undone. When a note filter hides part of an assignment, switch to **All notes** for the group controls.

[Space overview](README.md) · [Recovery and backups](../operations/README.md#monitoring-and-recovery)
