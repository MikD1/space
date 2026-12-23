# Views

A view opens in a tab and shows current workspace data. Use the built-in [Tasks](tasks.md) list for daily work or try a custom view from **Search Space**. Both work offline with the local service running.

## Try a custom view

| Command | What to try |
| --- | --- |
| **Task overview** | See [open tasks by period and project](tasks.md#custom-task-overview) on the same page. |
| **Bookshelf** | Add `- [ ] The Left Hand of Darkness — Ursula K. Le Guin` to `Books/Reading List.md`, or choose another note under **Source**. Select a cover, filter to **Unread** or choose **Open source**. **Mark as read** checks the box in the note. |

Changing a filter affects only the current tab. In the examples, keyboard focus stays on the current book or task when an unrelated file changes. Ask [Codex](codex.md) to work from the active selection and filters, or to build a view for your notes.

To try your own design, choose **Open custom view**. Enter an implementation ID and settings. Space loads the matching workspace code unless you select **Provide temporary code** and supply HTML, CSS and JavaScript. See the [view SDK](../../sdk/README.md) for examples. Save a temporary view before closing its tab or reloading Space.

## Saving a view

1. Select the desired source and filters. Choose **Save view**, pick a folder and enter an unused name.
2. Open the resulting `*.view.md` file from **Files** to see current results. In a saved task list, **Restore saved filters** discards temporary filter changes. **Return to built-in Tasks** opens the default list.
3. Save again under a different name to keep another set of settings. For example, “All Books” and “Want to Read” can use different filters on the same shelf.

Space saves new custom code under `.space/views/` and the first settings file in your chosen folder as one change. Variants share that code. Updating it or undoing an update affects every variant. Moving a note or folder in Space updates [structured source paths](../../sdk/README.md#write-a-view) in saved views.

In **Files**, you can open a saved view in another tab, rename or move it. Confirm **Delete view** to remove its settings file. An open task list keeps its filters and a running custom view becomes temporary. Source notes and shared code remain intact. [Undo](history.md) restores the file.

## What runs when you open a view

Space runs the current custom code in an isolated frame without a prompt, even after a Git pull. Opening or refreshing allows reads. Each edit requires a specific interaction or a [Codex action](../architecture/tools.md). Only you can confirm a deletion.

If the code is missing or incompatible, check the settings in the tab and use **Change history** to review the code change. Your source notes remain available in **Files**.

[Space overview](README.md) · [View authoring and review skills](skills.md)
