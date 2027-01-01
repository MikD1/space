# Views

Open **Search Space** (`Ctrl+K` or `Cmd+K`) and select **Views**. Leave the search empty to see every view or type a name. Each view appears once, including views with no file in **Files**. Select one to open it with its original settings and current workspace data. This works offline while the local service is running.

| View | What to try |
| --- | --- |
| [Tasks](tasks.md) | See today's open tasks or choose a folder, due date, status and grouping. |
| [Knowledge Graph](#knowledge-graph) | Explore connections and open the passages that link to a note. |

Built-in and custom views cannot use [temporary inputs](workspace.md#temporary-files-in-incoming) as sources. Save the files in an ordinary folder first. A `*.view.md` file in the root `Incoming/` opens as text.

## Knowledge Graph

Start on **All notes** with no selection. Larger dots have more referring notes. Hover to highlight direct connections. Zoom to reveal more names, drag a dot to reposition it or drag the background to pan. Use **Graph settings** to show arrows, color by folder, hide isolated notes or open notes directly on click.

Select a dot or search by name or path. With focus inside the graph, press `/` to start a search. Use the arrow keys and `Enter` to choose between matches. **Local** shows that note and its direct connections. On **All notes**, click the background or press `Esc` to clear the selection.

**Links** is the only control that opens or closes the panel. It starts closed. An open panel stays blank until you select a note. Selecting and clearing a note keeps the map the same size.

- **Backlinks** lists notes linking to the selection. **Outgoing** lists notes it links to and shows unresolved targets separately. Two links from the same note give two passages under one name.
- Select a note name in the list to focus it on the map. Choose a passage to open its source at that occurrence. **Back** restores the map and panel. If the source changed, refresh before trying again.
- The map draws up to 180 notes at once and shows the count. Search covers all notes. Lists show up to 40 passages per page. Check for an indexing or skipped-file warning before relying on an empty list.

The graph follows [internal note links](notes.md#internal-note-links). Edits, moves and undo update it automatically. Exploring it leaves notes and history unchanged. **Save view** remembers the selected note, scope, panel and display settings in a separate file.

## Create a view

In **Chat** or a [one-off request](codex.md#one-off-requests), tell [Codex](codex.md) what you want to see. For example, “Create a packing list grouped by person in Travel.” Space adds the packing list to **Views** and saves its first settings file in **Travel**.

To adapt Tasks or Knowledge Graph, ask Codex to use the original as a starting point for a custom view. The built-in view stays available with its original behavior.

Ask for tabs, switches, a search field, filters with a reset button or local covers. For example, “Show my Health records by year, with a search field and a tab for tasks in Health.” A view can [watch a folder](../../sdk/README.md#watch-data) for new records and update a changed note without rereading the others. If some notes could not be read or the task index is incomplete, check the warning before relying on an empty list.

## Follow files in a folder

Put photos in an ordinary folder such as `Travel/Italy`. Ask Codex in Chat to create a custom view.

> Make a photo gallery of Travel/Italy, including subfolders. Use the SDK gallery example. Open the original when I select a photo.

The [gallery example](../../sdk/recipes/gallery/view.js) loads up to eight images per page. **Next** and **Previous** switch pages. Select a photo to open it in Space. **Back** returns to the page with that photo highlighted. Hold `Ctrl` or `Cmd` while clicking to open a separate tab. If a cover fails, the filename and an explanation stay visible.

Add a photo on disk or move one into the folder in Space. The open view follows additions, replacements, renames, moves, deletions and undo. After creation it works offline without Codex, a CSV or links from notes.

The same [folder source](../../sdk/README.md#files-in-a-folder) can list files of any type, including notes, tables and attachments. Try “List the files directly in Receipts by modification date. Show the file size and let me open each one.” The usual [file viewer](workspace.md#read-files) shows PDFs, images and text, or details for other binary files. Check any warning about skipped files before relying on a count.

Folder lists exclude saved views, the root `Incoming/` and `.space/` trees, Git internals and filesystem links. To include a photo from [Incoming](workspace.md#temporary-files-in-incoming), save a copy in the chosen folder.

## Work with CSV data

Ask Codex, “Create a view of `Data/Expenses.csv`. Show travel expenses sorted by amount. Let me correct the amount, add an expense, delete a row or open the file.”

The view writes to the original CSV. Correcting a fare changes that record in place, even when the view lists it first. Change both the description and amount in one form and choose **Save**. One **Undo** restores both values. If the file changes while you edit, Space rejects the entire stale edit. The [example form](../../sdk/recipes/expenses/view.js) keeps your draft visible so you can copy it and check the latest record.

If you keep typing while Space saves, the example reports that the earlier values were saved and leaves the newer text visible. If someone moves a configured source in Space while you have a CSV form open, the old view disconnects. Copy your edits before choosing **Reload view**. Check the record at the new location before editing it again.

A view can update fields within one row, insert a row or remove a row per action. Removing a row takes effect immediately and can be [undone](history.md#undo-one-change-or-a-group). Use the [file editor](workspace.md#edit-csv-files) to change columns. A view that uses [column names](../../sdk/README.md#csv-files) can still find the right fields after you reorder columns or add new ones.

A view can show a local cover image directly by path, even if the record has no note. A [file link in the CSV](workspace.md#link-files-from-csv) keeps the path up to date when you move the image. Displaying an image alone creates no link.

## Saving a view

Changing a filter affects the current tab. To keep those settings in **Files**, choose **Save view** on the right of the navigation row. Select a folder and enter an unused name. Each save creates a new `*.view.md` settings file and opens it in the same tab. **Back** returns to the previous view. Rename the file to change the variant’s name.

For example, turn on folder colors in **Knowledge Graph** and save **Travel**. Turn on arrows and save **Routes**. Both files open the current graph with their own settings. **Views** still lists one **Knowledge Graph** with its original settings. Both files pick up graph improvements when you update Space.

In a saved task list, **Restore saved filters** discards your changes to the filters. **Return to built-in Tasks** opens the default list.

## Remove a file

In **Files**, rename, move or delete a view file like a note. **Delete view** removes that file's settings after confirmation. The open tab stays usable. The source notes, shared code and other files remain intact.

Even after deleting the last file and restarting Space, you can reopen the view from **Views** and save another file. To get the deleted file back with its own settings, use [Undo](history.md#undo-one-change-or-a-group).

## What runs when you open a view

Space supplies Tasks and Knowledge Graph. Your workspace holds the code for custom views. Listing views runs no view code. Opening or restoring any view runs its current code in an isolated frame without a prompt, even after a Git pull. A view can list ordinary files and read ordinary notes, CSV tables and supported images, including shared images. Opening an attachment in Space keeps the preview in the main window. An edit requires a specific interaction or a [Codex action](../architecture/tools.md). Space asks for confirmation when you delete a note from a view. A deletion by Codex takes effect immediately and appears in [Change history](history.md).

Updating shared custom code or undoing an update affects every file that uses it. Moving a note, CSV file or folder in Space repairs [structured source paths](../../sdk/README.md#write-a-view). If the code is missing or incompatible, check the settings in the tab and review changes in **Change history**. Your source notes remain available in **Files**.

[Space overview](README.md) · [View SDK](../../sdk/README.md)
