# Writing and revisiting notes

Write in Markdown without managing saves. Keep the current file up to date and make each recorded version easy to find again.

## Write without interruption

Save the file automatically after about a second of quiet. Leaving the editor or pressing Ctrl+S or Cmd+S writes the latest text immediately. Ordinary saves and automatic versions stay silent. Remove the note editor’s Save button and routine Saved and Unsaved labels. Keep quick undo for actions such as moving a note or completing a task.

If the service cannot save the text, keep the draft open and explain how to retry or compare it with disk. Warn before leaving an unsaved draft. If the file is safe on disk but its history is delayed, tell the writer which part failed.

## Find an earlier version

Each recorded version of typed text has one Git commit and one entry in Change history. The file can change many times between versions. Record changed text every five minutes during editing. When the writer finishes, record a final version if the text has changed since the last version. Opening another document, switching to reading mode or closing the edited Space tab finishes the edit. A click into Chat only saves the file.

| Time | What happens | Versions added |
| --- | --- | --- |
| 10:00 | Start writing in an existing note. | 0 |
| 10:01–10:03 | Write a paragraph, pause and revise it. Each pause saves the current file. | 0 |
| 10:05 | Record the edited paragraph. | 1 |
| 10:07 | Add another sentence and close the note. | 1 |

A restart at 10:03 recovers the last text already written to disk and records it once. Text still waiting in the browser can be lost if the browser is closed. Work by Codex and other editors stays separate.

Open a note’s history, inspect the text of a version and compare it with the current note. Restoring a version records its text as a new change. The version it replaces stays available. Undo of an individual change continues to preserve later work where possible.

The [interactive sketch](mockup.html) uses sample data. It shows five versions over 25 minutes. The preview controls belong to the demonstration only.
