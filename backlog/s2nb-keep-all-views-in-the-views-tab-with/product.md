# Views in Space

See the [views guide](../../docs/product/views.md) for user instructions.

## Find a view

Each built-in or custom view has one permanent entry in **Views**. It keeps its name and initial settings across restarts. A view can have any number of files in **Files**, including none. Each file opens the same view with its own settings.

Open **Search Space** with `Ctrl+K` or `Cmd+K` and select **Views**. An empty query lists all views, including **Tasks**, **Task overview**, **Bookshelf** and views created by Codex. Type a name to narrow the list. Selecting a view opens it with its initial settings and current workspace data, even when Codex is offline.

Within the overlay, views appear only in **Views**. Omit view entries from **All**, **Notes**, **Chats** and **Commands**. Keep view discovery and creation in **Views**.

## Add a view to Files

When Codex creates a view, it adds it to **Views** and immediately creates the first file in **Files** with the same settings. Opening an existing view from **Views** creates no file.

Change the source or filters in the open tab. Choose **Save view**, select a folder and enter an unused name. Space creates a file with the current settings. Saving again under a different name leaves the earlier file and the single entry in **Views** unchanged.

For example, save **Bookshelf** twice with different filters. All three ways to open the shelf read the current reading list.

| Open from | Name | Books shown |
| --- | --- | --- |
| Views | Bookshelf | All books by default |
| Files | All Books | All books |
| Files | Want to Read | Unread books only |

## Remove a file and return to the view

Deleting a file removes only that named set of settings. The open tab stays usable. Other files, the view code and the source notes remain intact.

Delete both shelf files and restart Space. **Views** still lists **Bookshelf** once. Open it and choose **Save view** to create a new file. To recover **Want to Read** with its original filter, undo its deletion in [Change history](../../docs/product/history.md#undo-one-change-or-a-group).

## View header

Keep the view name beside **Back** and **Forward**. Place **Save view** at the right end of the same navigation row, where a note shows **Edit Markdown** or **Read note**. Show the name once in the navigation row. The view content starts directly below it.
