# Views

Open **Search Space** (`Ctrl+K` or `Cmd+K`) and select **Views**. Leave the search empty to see every view or type a name. Each view appears once, including views with no file in **Files**. Select one to open it with its original settings and current workspace data. This works offline while the local service is running.

| View | What to try |
| --- | --- |
| [Tasks](tasks.md) | See today's open tasks or choose a folder, due date, status and grouping. |
| [Task overview](tasks.md#custom-task-overview) | See the same tasks by period and by project. Completing either occurrence changes one checkbox. |
| Bookshelf | Add `- [ ] The Left Hand of Darkness — Ursula K. Le Guin` to `Books/Reading List.md`, or choose another note under **Source**. Filter to **Unread**. **Mark as read** checks the box in the note. |

## Create a view

Ask [Codex](codex.md) to create a view, for example “Create a packing list grouped by person in Travel.” Space adds it to **Views** and creates its first file in **Travel** together. You can also choose **New view** in **Views** to [write your own](../../sdk/README.md#write-a-view).

## Saving a view

Changing a filter affects the current tab. To keep those settings in **Files**, choose **Save view** on the right of the navigation row. Select a folder and enter an unused name. Each save creates a new `*.view.md` file.

For example, save **Bookshelf** as **All Books**. Switch to **Unread** and save again as **Want to Read**. Open either file to use its filters. **Views** still lists one **Bookshelf** with its original settings. All three show the latest reading list.

In a saved task list, **Restore saved filters** discards your changes to the filters. **Return to built-in Tasks** opens the default list.

## Remove a file

In **Files**, rename, move or delete a view file like a note. **Delete view** removes that file's settings after confirmation. The open tab stays usable. The source notes, shared code and other files remain intact.

Even after deleting the last file and restarting Space, you can reopen the view from **Views** and save another file. To get the deleted file back with its own settings, use [Undo](history.md#undo-one-change-or-a-group).

## What runs when you open a view

Listing views runs no custom code. Opening or restoring a custom view runs its current code in an isolated frame without a prompt, even after a Git pull. An edit requires a specific interaction or a [Codex action](../architecture/tools.md). Only you can approve a deletion.

Updating shared code or undoing an update affects every file that uses it. Moving a note or folder in Space repairs [structured source paths](../../sdk/README.md#write-a-view). If the code is missing or incompatible, check the settings in the tab and review changes in **Change history**. Your source notes remain available in **Files**.

[Space overview](README.md) · [View authoring and review skills](skills.md)
