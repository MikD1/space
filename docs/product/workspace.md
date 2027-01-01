# Workspace and files

A workspace is one folder you own. It can hold [Markdown notes](notes.md), attachments and [saved views](views.md) side by side. Each workspace has its own settings, conversations and [change history](history.md).

## First launch

[Start Space](../../README.md#run-locally) with an existing writable folder in the Linux VM. Check backups and ignore rules first. Space uses or initializes Git in that folder and automatically commits eligible changes, including edits it observes from other apps.

Open the forwarded address in your browser. Choose **New note**, enter a name in the tree and press `Enter` to start writing. Use **Open note** to pick an existing note. **Files** is on the left and **Chat** starts closed on the right. Writing works offline while the service is reachable.

Opening a workspace leaves your folder structure in place and starts no model work. For help organizing your notes, [ask in Chat](skills.md#plan-a-workflow-in-chat) whenever you like.

To switch workspaces, restart the service with a different path and reload the browser. To [move a workspace](../operations/README.md#backups-and-restore), finish saving, stop Space and copy the folder including `.space` and `.git`. A full Git clone carries settings, conversations, file versions and completed assignments. Each clone starts with its own empty tab list. Codex credentials stay outside the workspace.

## File browser

**Files** lists folders first, then files, alphabetically within each group. The pen and folder with a plus at the top create a note or folder at the workspace root, even when a folder is selected. Use **+** on a folder row to create a note inside it. Row controls appear on hover and stay visible on touchscreens.

The paired chevrons collapse all folders, including nested ones. When every visible folder is closed, the same button expands the entire tree. It is disabled while you name an item or if there is nothing to expand.

Opening a note or file preview, following a link or switching tabs expands the file’s parent folders, highlights the row and scrolls it into view. Other branches stay as you left them. You can collapse the branch while reading or editing. It stays closed until you expand it or navigate into it again. If **Files** is hidden, the new location appears when you reopen the panel.

- Open a row’s menu with **…**, right-click or `Shift+F10`. Choose **Note history** on a note to [compare or restore its text](history.md#recover-note-text). **New folder** on a folder creates a subfolder.
- Use `F2` to rename, `Enter` to apply the [new name](notes.md#filenames-and-headings) and `Esc` to cancel. A folder rename shows how many files reference its contents.
- Use **Move to** or drag an item. Hover over a folder for half a second to expand it. Canceling the drag closes only folders that opened automatically. Moves and [link repairs](notes.md#internal-note-links) take effect together.
- Folders offer **Change icon** with 40 choices and **Use default**. Space saves your choice in `.space/settings.json` and commits it with the workspace.

## Temporary files in Incoming

Space creates `Incoming/` at the workspace root. Keep your originals elsewhere and copy files or folders into it on disk, before startup or while Space is running. Adding or opening files starts no model work.

**Files** shows `Incoming/` with a **Temporary** label as soon as it contains a file, even inside a subfolder. When the last file leaves, the folder disappears from the panel. Empty folders stay on disk.

- Space excludes this folder from Git before the first scan. `Events/Incoming/` and `Inbox/` remain ordinary folders. If the root name conflicts with an existing file, Git tracking or ignore rules, Space warns you and disables cleanup. [Resolve the conflict](../operations/README.md#incoming-conflicts-and-recovery) before using it.
- Browse the folder and [preview files](#read-files) read-only. Markdown, CSV and saved view files open as plain text. Ordinary editing, moving, deleting, pinning and linking are unavailable here. Search, Tasks and views skip these files.
- Ask [Codex](codex.md#search-the-web-analyze-files-and-work-with-images) to copy selected files byte for byte or save [the result of a script](knowledge.md#combine-scans-into-a-pdf). Saving leaves the inputs in place. The result has [Undo and Redo](history.md#undo-one-change-or-a-group).

**Cleanup is permanent.** When you ask or an applicable [workspace skill](skills.md#working-with-incoming) calls for cleanup, Codex can remove processed copies without another prompt, including files it decided to leave out. There is no trash, Git version or Undo. Unprocessed, changed, unreadable and newly arrived files stay available. See the [gallery example](knowledge.md#choose-photos-for-a-gallery).

A [full folder backup](../operations/README.md#backups-and-restore) includes temporary files and local progress. A Git clone omits both. Chat text, including filenames you or Codex write in messages, still travels in Git.

## Create or replace a file

Editors, [views](views.md#what-runs-when-you-open-a-view) and Codex work with the same ordinary files. The format determines what you can edit. Checking a [task](tasks.md) changes its Markdown line. You can correct a fare in the [CSV table or source text](#edit-csv-files), use a [view](views.md#work-with-csv-data) or ask Codex to update the same record. If you save a different fare first, Space rejects an update based on the older version.

To save a whole file, use a [view action](views.md#read-and-save-reports) or ask Codex. Both work with binary files, even formats Space cannot preview. **Files** has no control to upload or replace a file from your device.

| Action | What Space checks | Result |
| --- | --- | --- |
| Create | The destination is unused. | A new file appears. If the name is taken, the existing file stays intact. |
| Replace | The file still matches the version the view or Codex inspected, with no conflicting draft. | The contents change at the same path, preserving links even if a [Markdown heading](notes.md#filenames-and-headings) changes. |

Space tracks versions automatically and saves only when it can [undo the change](history.md#undo-one-change-or-a-group). A failed creation never triggers a replacement. If the destination changed or disappeared, check the latest files before trying again.

## Read files

Space reads up to 32 MiB at once as text. Views and Codex can read larger files in byte ranges.

Select a file in **Files**, open it from a [custom view](views.md#follow-files-in-a-folder) or follow its local link from a note or Chat. The file opens in the current tab. Hold `Ctrl` or `Cmd` when you click to keep the previous document open. **Back** and **Forward** work as in notes.

- **PDFs** open at page one. Scroll or enter a page number, zoom in to read small print and use **Fit to width** to return to the width of the tab. Select text to copy it. Scanned pages are visible even when there is no text to copy. [Page links](notes.md#attachments-and-images) jump straight to the cited page.
- **Text** shows the original lines of JSON and other UTF-8 files, including files without extensions. Select text to copy it. HTML and scripts stay plain text. Space labels a partial preview when a file exceeds 1 MiB.
- **Images** fit in the tab. Click to see the original size and click again to fit. Space supports PNG, JPEG, GIF, WebP, AVIF and BMP up to 20 MiB each.
- **Other binary files** show the filename, type and size.

Switching tabs or using **Back** preserves your reading position during the session. Reloading opens the document at the beginning.

Space accepts PDFs up to 32 MiB and 10,000 pages. An individual scan or other image inside a PDF can contain up to 33,554,432 pixels. Space shows an error when it encounters a larger image or a document that requires a password. Damaged PDFs and exceptionally tall documents that exceed the browser’s scrolling limit may also fail to open.

Previews are read-only and refresh when Space detects a change on disk. Opening a file leaves the original and change history untouched. The file stays outside note search and task lists. Reading needs only the local workspace service.

## Edit CSV files

Open `Data/Expenses.csv` from **Files** or a link. Space treats the first record as column names. A click places the cursor in a cell. The pale background follows the cell being edited. `Enter` moves down, `Tab` moves across, `Shift+Enter` adds a line inside a cell and `Esc` cancels the current cell edit.

- Choose **Add row** below the table or open a row number to insert above or below it or delete that row.
- Choose **+** at the right of the header to add a column. Open a column name to rename it, insert a column on either side or delete it. New cells start empty. A table needs at least one column.
- The pencil opens the original CSV text. The book returns to the table. Both modes and all tabs for that file share one draft. Use the undo and redo arrows for recent edits.

Space [saves automatically and checks for conflicts](notes.md#save-and-resolve-conflicts). Use `Ctrl+S` or `Cmd+S` to write immediately. A [custom view](views.md#work-with-csv-data) reads the saved file. [Change history](history.md) records saved versions. [Search Space](search.md#find-a-csv-record) finds saved records in **All** and **CSV**. Task lists use Markdown only.

Use ordinary UTF-8 `.csv` files up to 1 MiB outside `.space/` and the root `Incoming/`. Save a downloaded CSV in an ordinary folder to edit it. Larger text files show a read-only prefix. Space recognizes comma or semicolon separators, double quotes and multiline values. It keeps leading zeros and displays formulas as text.

Tables support up to 1,000 columns and 100,000 fields including the header. If rows have different widths, quotes are broken or the table exceeds these limits, Space opens the source for editing. For quoting or row errors, **Go to error** jumps to the affected record. Correct the text and choose the book to view the table again.

## Link files from CSV

Put a single path starting with `./` or `../` in a data cell. Start from the folder containing the table. For example, in `Travel/Trips.csv`, `./Trips/Day 1.md` points to `Travel/Trips/Day 1.md` and `../.space/attachments/2026-12/cover.webp` points to a shared image. Use literal spaces and `#` characters. Plain values like `Trips/Day 1.md` stay text.

Click to edit. Hold `Ctrl` or `Cmd` and click to open the file in a new tab. Links work in any column, independently of views. They can point to ordinary workspace files or shared attachments.

Move or rename the table, a linked file or a folder in Space to update verified paths. **Undo** reverses the move and repairs together. Before deleting a file in **Files**, check the list of affected tables and notes. Space leaves missing targets as written. Ask [Codex](skills.md#what-codex-receives) to find broken links.

## Settings

Open the gear beside the workspace name at the bottom of **Files**. **Show .space folder** changes the file tree in this window, even while Codex is disconnected. The same command is available in **Search Space**.

Choose [a model and reasoning level](codex.md#choose-a-model) separately for Chat and Search Space. These preferences belong to the workspace. You can undo a change in **Change history**.

## Inside the workspace folder

Space keeps its files in `.space` at the root of your workspace.

| Contents | What travels with a full Git clone |
| --- | --- |
| `instructions.md`, `skills/` | Optional [personal preferences and workflows](skills.md) in Markdown |
| `attachments/YYYY-MM/` | [Images pasted or dropped into notes and files downloaded by Codex](notes.md#attachments-and-images), grouped by month |
| `chats/` | Conversation transcripts in Markdown |
| `settings.json`, `views/` | Folder icons, Codex defaults, custom view code and its original settings |
| `assignments/` | A JSON file for each unfinished Codex request, including requests you can retry |
| `tabs.json`, `pending/` | These stay on this copy. They hold open tabs, recovery data and progress on [temporary inputs](#temporary-files-in-incoming). |

Git keeps [change history](history.md) and completed assignments in the commits themselves. While you write, the file on disk can be newer than the last commit. Space keeps temporary recovery data in `.space/pending/` until it records the version. Finish editing before making a clone.

The `.space` folder starts hidden. [Showing it](#settings) reveals accessible files. Protected records and `.git` stay hidden. Hiding the folder leaves open tabs intact. Neither `.space` files nor `*.view.md` settings enter note search or task lists. Chat messages remain searchable under **Chats**.

## Deletion and recovery

Codex can delete notes, files and whole folders in [Chat or Search Space](codex.md) without a confirmation step, even while the browser is closed. For ordinary deletions, open **Change history** → **All notes**, expand the Codex entry and choose **Undo**. [Incoming cleanup](#temporary-files-in-incoming) has no recovery step.

Space blocks moves and deletions of files larger than 256 MiB or paths excluded by Git because **Undo** could fail. A single such file blocks deletion of the containing folder. If Space cannot verify or undo a link repair, it identifies the blocking file and leaves the move unapplied.

When you delete something yourself, Space asks you to confirm and shows which links will break. For a folder, expand **Contents** to see the files behind the counts. You also confirm when clicking **Undo** or **Redo** would delete something.

[Undo](history.md#undo-one-change-or-a-group) restores a folder with its contents. If the name is taken, Space reports a conflict and preserves the existing files. Committed versions remain in Git history.

## Tabs and navigation

Long tab titles end in an ellipsis. The **+** button sits beside the last tab and stays visible when the row scrolls horizontally.

Each click on **+** opens a blank **New tab** with the workspace name. **New note** starts a note at the root. **Open note** brings up the picker when notes are available. Cancel either action to stay on the start page.

When you start a note in a blank tab, you can switch tabs while naming it. Space opens the note in the original tab. If you have closed that tab or filled it with another document, the new note gets its own tab.

Notes, CSV files, file previews, views, local links and task sources open in the active tab. The first document replaces the start page, so **Back** begins with that document. Hold `Ctrl` (`Cmd` on macOS) while clicking to open a separate tab.

Drag tabs to reorder the single row. **Back** and **Forward** (`Alt+←` and `Alt+→`) navigate within one tab. Going back from a task restores the list filters and scroll position. Closing the last tab shows the start page with no tabs open. All files stay in place.

Space saves tab order and selection in `.space/tabs.json` outside change history. Reloading restores blank tabs and opens notes, file previews, views and **Change history** with current data. A view opened from **Views** uses its original settings. A view opened from **Files** uses that file’s settings. Space skips missing files. If the active tab is gone, it selects the next surviving tab or the previous one at the end. Edit mode, cursor, scroll, navigation history and temporary filters last only for the session.

## Interface guidelines

Space uses English controls and preserves your content’s language. Inter ships locally for Latin and Cyrillic text. The navigation row shows **Back**, **Forward**, the path and actions for the active document.

Your browser remembers whether **Files** and **Chat** are open and how wide you made them, even if you close every tab. Reloading restores these choices for the same workspace and address in this browser profile. Clearing site data resets them. If your browser blocks storage, your choices last until you reload. To return to a conversation, use [Chat history](codex.md#chat-history).

Drag a divider or focus it and use the arrow keys to resize a panel. Hiding it keeps your chosen width. Double-click the divider to restore automatic sizing. Panels can shrink to fit a smaller window.

**Files** opens over the document at widths up to 989 px. **Chat** does so up to 770 px and fills the window up to 510 px. Space remembers which panel was open over the document separately from the panels you keep beside it. Press `Esc` to dismiss it and return focus to the active tab.

[Space overview](README.md) · [Window controls for Codex](../architecture/tools.md#window-controls)
