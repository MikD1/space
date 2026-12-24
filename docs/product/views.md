# Views

Open **Search Space** (`Ctrl+K` or `Cmd+K`) and select **Views**. Leave the search empty to see every view or type a name. Each view appears once, including views with no file in **Files**. Select one to open it with its original settings and current workspace data. This works offline while the local service is running.

| View | What to try |
| --- | --- |
| [Tasks](tasks.md) | See today's open tasks or choose a folder, due date, status and grouping. |
| [Task overview](tasks.md#custom-task-overview) | See the same tasks by period and by project. Completing either occurrence changes one checkbox. |
| Bookshelf | Add `- [ ] The Left Hand of Darkness — Ursula K. Le Guin` to `Books/Reading List.md`, or choose another note under **Source**. Filter to **Unread**. **Mark as read** checks the box in the note. |
| [Knowledge Graph](#knowledge-graph) | Explore connections and open the passages that link to a note. |

## Knowledge Graph

Start on **All notes** with no selection. Larger dots have more referring notes. Hover to highlight direct connections. Zoom to reveal more names, drag a dot to reposition it or drag the background to pan. Use **Graph settings** to show arrows, color by folder, hide isolated notes or open notes directly on click.

Select a dot or search by name or path. With focus inside the graph, press `/` to start a search. Use the arrow keys and `Enter` to choose between matches. **Local** shows that note and its direct connections. On **All notes**, click the background or press `Esc` to clear the selection.

**Links** is the only control that opens or closes the panel. It starts closed. An open panel stays blank until you select a note. Selecting and clearing a note keeps the map the same size.

- **Backlinks** lists notes linking to the selection. **Outgoing** lists notes it links to and shows unresolved targets separately. Two links from the same note give two passages under one name.
- Select a note name in the list to focus it on the map. Choose a passage to open its source at that occurrence. **Back** restores the map and panel. If the source changed, refresh before trying again.
- The map draws up to 180 notes at once and shows the count. Search covers all notes. Lists show up to 40 passages per page. Check for an indexing or skipped-file warning before relying on an empty list.

The graph follows [internal note links](notes.md#internal-note-links). Edits, moves and undo update it automatically. Exploring it leaves notes and history unchanged. **Save view** remembers the selected note, scope, panel and display settings in a separate file.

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
