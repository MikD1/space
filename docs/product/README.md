# Space

Space is a personal app for working with Markdown notes and an AI agent. You can write, read, search and manage tasks in a folder you own. When you need help, ask Codex to work with those same files. You can build custom views and teach Codex how to handle recurring assignments.

[First-release scenarios](#first-release-scenarios) · [Interactive prototype](#interactive-prototype) · [Key concepts](#key-concepts) · [Working with Codex](#working-with-codex) · [Tools](../architecture/tools.md) · [Skills](skills.md) · [Technical decisions](#technical-decisions) · [Long-term vision](#long-term-vision)

## Who Space is for

The first user is the project author. He takes notes in Obsidian, develops ideas in ChatGPT and works with agents when writing software. He wants the same freedom to use agents in his personal life while keeping control of his files.

Today, an agent rarely sees his notes, and the results of discussions stay in separate chats. Returning to an old idea means remembering where it came up, finding the material and explaining the problem again.

Space is for people who want to draw on what they already know, delegate routine work and decide for themselves how their workspace should evolve.

## First-release scenarios

[Space v1](../architecture/design.md#first-version-scope-and-constraints) runs in a local Linux virtual machine (VM). The browser shows one workspace per running instance and one active document at a time. Codex is the only integrated agent. The [prototype](#interactive-prototype) also explores some later ideas.

### Build a personal knowledge base

Start with an empty folder or an existing collection of files. Add selected materials, such as old Markdown notes, a [ChatGPT export](#chatgpt-exports) and original documents. Ask Codex to [organize the material](#first-pass-through-existing-materials). In Chat, review sample notes and agree on the rules. Codex creates a new set of linked notes and leaves the inputs in place for review.

Inspect the result in `Files` or open the affected notes from the [change card](#multiple-changes-in-one-assignment). Undo individual changes or the entire assignment. Keep useful [original documents](#attachments-and-images) alongside the notes so Codex can consult them again. Decide which inputs to delete. Later, ask Codex to [organize incoming files](#new-materials) using the same rules.

### Manage daily tasks

Write tasks under headings in project notes. In the built-in [`Tasks` view](#built-in-tasks-view), select the projects folder, filter for open tasks and [save the view](#saving-a-view). Open it from `Files` each morning. Check off a task, postpone it by one day or go straight to its line in the note.

Every change updates the [source note](#tasks). Reopening the view shows the current list. The entire workflow works without Codex.

### Research and brainstorm

Start a conversation in Chat and [ask Codex to record decisions](#recording-decisions-during-a-discussion). While drafting the Space product description, for example, Codex can find earlier discussions, suggest options and write down decisions as you make them. Keep the target note open or read it at the end.

You have both a Markdown note and the [full conversation](#chat-history). A month later, open the note, find the message explaining a decision and resume the discussion.

### Interactive prototype

Open the [Space prototype](./mockup.html) locally in a browser. Each link starts an independent example. The examples below use the “Notes” workspace. The prototype works offline. It simulates folder access, the Codex connection and replies. Edits live in browser memory. `Reset demo` above the window restores the example.

| Scenario | Try it | What to check |
| --- | --- | --- |
| [Organize an inbox](./mockup.html#chat) | Click `Connect Codex`. Select and send the suggestion about “Inbox”, then select `Keep one list` and send the reply. | Expand `View changes` in the [completed report](./mockup.html#changes). Use `Undo` and `Redo` on the first move. Watch “Dining Table Lighting” in `Files`. |
| [Daily tasks](./mockup.html) | Postpone “Choose a faucet” by one day. Switch to the “Apartment” tab, then back to `Tasks`. Click `Undo` in the notification. | The task leaves `Today` and shows `Tomorrow` in the note. After undoing, click the task text and use `Back` to return to the same list. |
| [Project discussion](./mockup.html#brainstorm) | Select `In the same tab` and send it. Open “Space Overview” using the link under the chat heading. | Compare the entry with the change card. In the [example a month later](./mockup.html#overlay), open a message under `Chats`, move to the next match and use `Results` to return. |

**Prototype only.** Try the [folder picker](./mockup.html#start) with `Open folder` → “Drafts” → `Open` to see an empty workspace. The switcher at the bottom of `Files` and the split controls under `Arrange tabs` demonstrate [future navigation options](#future-window-layouts). For a side-by-side version of the task example, choose `Split right` before postponing the task. The first release [opens the configured folder directly](#first-launch) and uses a single row of tabs.

The first release also supports workflows that the prototype only simulates or omits.

- Restore tabs after a restart and continue accepted assignments while the browser is closed.
- Create custom views and group tasks by due date or heading.
- Work with original documents and embedded images, and inspect and compare full file versions. The prototype uses a built-in illustration.
- Work with real files and Git history, including when the Codex CLI is missing or disconnected.

## Four principles

### 1. Users own their data

Space stores materials and settings in the user's folder. Each note is a Markdown file that opens in a plain text editor. Attachments keep their original formats. You can stop using Space or Codex and open the same folder in another editor without exporting anything.

### 2. Notes work independently of the agent

Start with an empty folder or existing notes. Read and edit, manage tasks, search, follow links and switch between open documents without a Space account, an internet connection or an agent. The local service must be running and reachable from the browser. Codex has its own connection and account requirements.

### 3. People and agents work with the same material

In one window you can write, discuss the text and see what Codex changes. Select a passage, ask a question and request related notes. Codex can open the relevant passage and edit the note. Space shows every agent edit and lets you undo it.

You can delegate actions available in the interface and continue where Codex left off. For example, ask Codex to open a bookshelf, select a cover and ask, “Who recommended this to me?” Codex can identify the selected book and show the original recommendation.

### 4. Users can adapt Space to their needs

Space requires no particular folder hierarchy, note types, templates or mandatory fields. Develop and revise conventions with Codex using real notes.

A reading list might live in one note for years. When you want to choose books by their covers, ask Codex to create an interactive shelf. Select a book, open its source note and continue the conversation.

## Key concepts

| Term | Meaning in Space |
| --- | --- |
| [Workspace](#workspace) | The folder served by a Space instance, including its subfolders, files, settings, change history and chat history. |
| File, [note](#markdown-editor) and [attachment](#attachments-and-images) | A note is a Markdown file. An attachment is a file used as a source or illustration, such as a PDF or photograph. |
| [Task](#tasks) | One Markdown task list item in a note. Every appearance of a task points to the same source line. |
| [View](#views) | A way to work with data, such as the Markdown editor or a task list. A saved view describes how to display current data. |
| [Document area and tabs](#tabs-and-navigation) | The center of the window shows the active tab. `Files` and `Chat` are independent side panels. |
| [Tab state](#returning-to-work) and [layout](#future-window-layouts) | Space remembers tab order and selection automatically. A named layout is a proposed template for a future release. |
| [Chat](#side-chat) and [conversation](#chat-history) | `Chat` is the side panel. A conversation is a sequence of messages you can resume from chat history. |
| [Overlay](#search-and-command-overlay) | A temporary field over the window for searches, Space commands and one-off requests to Codex. |
| [Agent and assignment](#working-with-codex) | The agent is the AI assistant connected to Space. An assignment is a piece of work entrusted to it. One conversation can contain several assignments. |
| [Edit and change card](#applying-and-undoing-edits) | An edit changes saved data. A change card groups agent edits by assignment for review, undo and redo. |
| [Space API](#shared-actions), [instructions and skills](#instructions-and-skills) | The API lets Codex perform Space actions. Instructions define working conventions. A skill describes how to carry out a particular task. |

## Workspace

Choose an existing writable folder accessible to the VM when starting Space. It can be empty or contain materials. This folder is the workspace root. Browsing subfolders leaves you in the same workspace.

Notes, attachments and saved views can sit together anywhere in ordinary workspace folders. A “Bookshelf” view can live next to the book notes. Previous versions live in the workspace's own Git repository.

You decide whether to keep work and personal materials together. Separate workspaces have their own files, settings, instructions, change history and chat history. To change the workspace served by an instance, restart the service with a different folder.

### The .space folder

Space creates `.space` at the root. It holds settings, the open tab list, conversations, assignment and change records, custom view code and any local [instructions and skills](skills.md). You can [show the folder](#file-browser) in `Files`. Git stores version history in `.git`, which stays hidden.

To move the entire workspace, let pending writes finish, stop the service and copy the folder, including both `.space` and `.git`. Start Space with the new path. A full Git clone carries committed notes, settings, conversations and versions. Only a folder copy includes local tab state. Codex credentials stay outside the workspace.

### First launch

[Start Space in the VM](../architecture/design.md#running-space), forward its port to the host and open the local address in a browser. Space opens the configured workspace directly. If the path is invalid or inaccessible, the service identifies the problem so you can correct it. No registration, tutorial or agent setup is required to start writing.

| Window area | First visit without saved tabs |
| --- | --- |
| Left | `Files` shows the workspace tree and actions to create a note or folder at the root. |
| Center | The empty document area offers `New note` and `Open note`. The latter is disabled until notes are available. |
| Right | The `Chat` button opens the initially collapsed panel. |
| Bottom of `Files` | The current folder name can appear as plain text. |

At widths up to 989 px, `Files` starts closed and opens over the document. `Chat` opens over the document up to 770 px and fills the window up to 510 px. Closing a panel returns focus to the active tab.

You can ask Codex to build a custom home view showing today's tasks and recent notes. Space ships without a built-in home page in the first release.

### Returning to work

Space automatically saves the ordered list of restorable tabs and the active position in `.space/tabs.md`. On reload or restart it opens current content in that order. If a target is missing, Space skips it. If the active tab is missing, Space selects the next available tab or the previous one at the end of the list. Closing every tab leaves the document area empty on return.

For example, if you switch between a trip plan and a reading list, both tabs reopen with the last one selected. Editor mode, cursor position, scrolling, temporary filters, navigation history and panel sizes last only for the live session. [Save a custom view](#saving-a-view) to reopen it later.

Saving tab state never creates a saved view, an agent notification or an entry in `Change history`.

## Getting started and extending Space

Once the workspace opens, choose where to put a note and start typing. Organizing old materials, connecting Codex and setting up views can wait.

Space provides the basic tools for finding a note, selecting a passage, opening another document and adjusting the side panels. In the first release, custom views are the way to extend the interface. Custom toolbar buttons, context menu items, overlay commands and keyboard shortcuts are ideas for later.

### Interface guidelines

[Obsidian](https://obsidian.md/help/tabs) is the main reference for the working window. Someone familiar with it should know how to find a note, open another tab and collapse the side panels to make room for text. [VS Code](https://code.visualstudio.com/docs/configure/custom-layout) is an additional reference for keyboard navigation.

Commands, hints, dates, notifications and errors are in English. Filenames, saved view names, note text, prompts and replies keep the user's language. The prototype uses English sample content.

Space includes Inter for Latin and Cyrillic text in the window and custom views. It works offline. Use a light window, comfortable row spacing and thin dividers. Below the tabs, place `Back`, `Forward` and the document path on one line, with the current page action on the right. Give every icon-only button a tooltip and an accessible name.

### Views

The Markdown editor, `Tasks`, `Change history` and a custom bookshelf all open in tabs in the document area. `Files` and `Chat` occupy the side panels. [Search and commands](#search-and-command-overlay) appear over the window.

**Built-in views** ship with Space. Open `Tasks`, choose a folder and filter the list immediately. You and Codex can change the active view's settings and position in the tab list. The original built-in view is always available.

**Custom views** are created by you or by Codex at your request. For example, ask, “Show my books on a shelf with their covers.” Codex can build an interactive shelf from the notes and open it in a tab.

Try **Bookshelf** or **Task overview** in **Search Space**. The first example reads checkbox lines like `- [ ] Title — Author` in `Books/Reading List.md`. The second starts with `Projects`. Choose a different source in either view. When an unrelated file changes, keyboard focus stays on the current book or task.

**Open custom view** takes an existing implementation ID or temporary HTML, CSS and JavaScript. Unsaved views last until you close them or reload Space.

Use either kind of view immediately or [save a variant](#saving-a-view). Filter the shelf to unread books, then ask, “Pick three of these for my trip.” Codex sees the current filter. Changing a filter leaves both the notes and saved settings untouched.

The collection of built-in views can grow over time. For example, the project author can try a view in his own workspace and later contribute it to the Space repository for a future release.

The first release displays views in tabs. Embedding a view inside a note is deferred. Links, images and checkboxes remain part of the Markdown.

#### Saving a view

`Save view` writes the current settings to a file in a folder you choose. Pick a valid name available in that folder, or ask Codex to save the view. Open it from `Files` to see current data, even with Codex disconnected.

Each `*.view.md` file stores the implementation ID, sources, filters, grouping and other settings. The first save of a custom view also stores its HTML, CSS and JavaScript under `.space/views/`. Variants [share that code](../architecture/design.md#shared-code-and-independent-settings) and keep separate settings. Updating the shared code affects all its variants and can be undone once for all of them.

Temporary filter changes stay in the current tab. In a saved task view, `Restore saved filters` returns to the saved settings and `Return to built-in Tasks` opens the original view.

| Setup | What opens from `Files` |
| --- | --- |
| In `Tasks`, select “Projects”, `Open` and `Any date`. | “Open tasks” lists all open tasks in the folder, including those added since the view was saved. |
| Save the shelf with all books, then save an unread-only variant. | “All Books” and “Want to Read” use different filters on the same shelf. |

The saved view menu offers `Open`, `Open in new tab` and `Delete view`. After you confirm deletion of an open task view, `Tasks` keeps the current filters. A running custom view stays open as a temporary view until closed. Source notes, attachments, tasks and shared code remain intact. `Undo` restores the saved view file.

### Tabs and navigation

The first release has one ordered row of tabs. One tab is active whenever the row is nonempty. Each tab keeps its own navigation history, position and filters while open.

| Action | Result |
| --- | --- |
| Click a note or saved view in `Files`, an internal link or the text of a task. | The target opens in the active tab. Space creates the first tab if necessary. |
| Choose `Open in new tab` or hold `Cmd` on macOS or `Ctrl` on Windows and Linux when clicking. | The target opens in a new Space tab. |
| Click `+` beside the tabs and select a note or view in `Search Space`. | The target opens in a new tab. Closing the overlay leaves the existing tabs unchanged. |
| Use `Back` or `Forward`, or press `Alt+←` or `Alt+→`. | Return to the previous or next location in this tab. Going back from a task's source restores the list filters and scroll position. |
| Close the last tab. | The document area is empty. The underlying file remains available. |

Drag a thin divider to resize a side panel. At its minimum size the panel stays open. Double-click the divider to restore its default size. Codex can use the same tab, panel and navigation actions through the Space API.

### Future window layouts

The prototype explores **tab groups**. `Arrange tabs` or the overlay offers `Split right` and `Split down`. The active tab stays in place. The previous tab appears beside or below it. If only one tab is open, both groups show the same document. To compare two notes, open the second in a new tab and choose `Split right`.

In the prototype, drag a tab between groups or use `Move tab to other group` to move its history with it. `Stack groups`, `Arrange side by side` and `Merge groups` change the arrangement. A divider adjusts the proportions. Double-clicking it resets them.

**Named layouts** are a further proposal. A layout would specify the arrangement and dimensions of panels and tab groups and the types of views in each group. Files, conversations, tabs and reading positions would stay separate. A “Research” layout might put a source article on the left, notes in the middle and Chat on the right. Reuse it tomorrow with a trip plan and a timetable.

You or Codex could save several templates as text files under `.space`. Later changes to the live window would update its state independently. Only an explicit save would change a template. Both tab groups and named layouts are outside the first release.

### Shared actions

Codex can open a note in another tab, postpone a task or move a folder with its links. It uses the same [Space actions](../architecture/tools.md) as the interface. All edits follow the same [review and undo rules](#applying-and-undoing-edits). Only you can approve a deletion.

### Instructions and skills

Instructions set workspace-wide preferences. A skill describes how to handle a particular request. For example, `retrieval` guides Codex to check a decision against the original conversation before citing it. See [the six built-in skills](skills.md) for examples and how to customize them.

### Examples for new users

| Request | What Codex does |
| --- | --- |
| “Find where I wrote about this before.” | Finds a related passage and opens it in another tab, preserving the original selection. |
| “Help me organize this folder.” | Proposes an arrangement using examples from your files and asks clarifying questions. |
| “Collect open tasks from my notes.” | Shows a task list with a link to each source line. |

## File browser

The left panel, `Files`, shows folders first and then files, each group in alphabetical order at every level. The header offers actions to create a note or folder at the root and to collapse the panel. The footer can show the workspace name.

The [`.space` folder](#the-space-folder) is hidden by default. The [overlay](./mockup.html#space-folder) offers either `Show .space folder` or `Hide .space folder`. This changes only the tree. Open tabs, edits, chat history and change history remain available. Neither `.space` nor saved view files appear in note search or task lists, even when visible in `Files`.

### File and folder actions

Hover over a row to reveal the ellipsis. A folder also has a plus button for a new note. On devices without hover, these buttons remain visible. Use the ellipsis or `Shift+F10` to open the menu. On wide screens it appears to the right of the row.

| Item | Menu actions |
| --- | --- |
| [Note](./mockup.html#note-tab) | `Open in new tab` first, followed by `Rename`, destinations under `Move to` and `Delete note`. |
| [Folder](./mockup.html#file-actions) | `New folder` creates a subfolder. Other actions include `Rename`, `Change icon`, destinations under `Move to` and `Delete folder`. |
| [Saved view](#saving-a-view) | `Open`, `Open in new tab` and `Delete view`. |

Enter a name directly in the tree when creating or renaming an item. `Enter` confirms and `Esc` cancels. `F2` starts a rename. When renaming a folder, the field shows how many notes will need link updates. A [new note](./mockup.html#new-note) opens blank in editing mode in the current tab.

Move a note or folder with `Move to` or by dragging it. Hover over a folder for half a second during a drag to expand it, even when it is empty. Canceling the drag collapses only the folders expanded automatically. Moves take effect immediately. `Undo` and `Redo` cover both the move and [link updates](#internal-note-links).

Only folders support [`Change icon`](./mockup.html#icons). `Use default` restores the standard icon. The choice lives in workspace settings. Notes and saved views have fixed icons. The prototype offers 20 monochrome folder icons. The target for the first release is about 40.

### Deletion and recovery

Space always asks for confirmation before deleting a note, folder, attachment or saved view. This includes empty folders, unreferenced notes and repeat deletions through `Redo`. The [note deletion dialog](./mockup.html#delete-note) lists other notes that link to the target. For a [folder](./mockup.html#delete-folder), Space shows counts of its contents and references from outside it. The contents list starts collapsed.

Undo a deletion from the notification or [change history](#change-history). Restoring a folder restores its contents. If the previous name is taken, Space reports a conflict and preserves the existing data.

## Getting information into Space

The simplest way to add information is to choose a folder, create a note and write. You decide when to involve Codex.

| Situation | Action | Result |
| --- | --- | --- |
| Capture a thought quickly | Add a few lines to a relevant note. | The thought is there the next time you return to the topic. |
| Ask Codex to make an entry | “Record that I watched Interstellar and gave it 9 out of 10.” | Codex updates a suitable note or creates one. |
| Work from existing material | Put a PDF, photograph or other file in the workspace and ask Codex to review it. | Codex helps link the original to existing notes or writes a new note based on it. |
| Keep the outcome of a conversation | Ask Codex to save the decisions after the discussion. | You can find the result without rereading the entire conversation. |

## Markdown editor

A new note opens in editing mode and an existing note in reading mode. An icon button at the right of the navigation row switches modes while preserving your position. The prototype uses an 18-pixel mode icon and 17-pixel arrows. The idle button has no border or background.

Use Ctrl+S or Cmd+S to save without leaving the editor. Each open tab remembers its mode and position during the session. Switch to another tab and back to resume an edit. Tabs showing the same note share the current text. On [restart](#returning-to-work), existing notes reopen in reading mode.

| Mode | Content | Button |
| --- | --- | --- |
| [Editing](./mockup.html#editor) | The entire Markdown source, including markup, link paths, checkboxes and dates. | The book icon, `Read note`, switches to reading mode. |
| Reading | Formatted text with headings, lists, links, images and checkboxes. | The pencil icon, `Edit Markdown`, opens the source. |

Space saves after a short pause and when you leave the editor, close a Space tab or explicitly save. `Saved` means the service has acknowledged the change. If the VM connection drops, the open browser keeps the unsent draft and shows `Unsaved`. Closing the browser can lose unsent text. After a conflicting edit, compare the versions and resolve the conflict before retrying.

Block editing is outside the first release. A visual editor and live preview are possible later additions.

### Filenames and headings

Space keeps the filename stem and the first level-one heading (`#`) in sync if they previously matched. Renaming the file updates the heading. [Changing the heading](./mockup.html#edit-heading) renames the file and repairs links when the cursor leaves the line. An independently named heading stays independent. Headings inside code blocks do not count.

The same naming rules apply in `Files` and in the heading. The name must be nonempty and unique in the folder, ignoring case. It cannot start with a dot or contain `\ / : * ? " < > |`.

For an [invalid or duplicate name](./mockup.html#heading-conflict), Space explains the issue and blocks the rename. `Enter` and `Tab` keep the field ready for correction. `Esc` or leaving the line restores the previous heading. Edits to the rest of the note are saved.

### Actions in reading mode

Follow links, check or reopen tasks, change due dates and select a passage to discuss with Codex. Switch to editing mode to change the prose.

For example, type `### Kitchen` and then `- [ ] Choose a faucet`. Reading mode shows a heading and an open task. Checking the box changes the source to `- [x] Choose a faucet` and keeps the note in reading mode.

### Internal note links

Type `[[` and part of a name in the editor, then [choose a suggestion](./mockup.html#links). Both link and `@` mention suggestions show the folder and a short text preview when available. Use the arrow keys to select a note and `Enter` to insert it. Space writes the exact path from the workspace root without the extension, such as `[[Projects/Apartment]]`. Reading mode displays “Apartment”. A link like `[[Apartment]]` points only to `Apartment.md` at the root. If that file is missing, the link stays unresolved.

When a note or folder moves or changes name, Space repairs confirmed references. For example, renaming “Apartment” to “Apartment Renovation” changes the link to `[[Projects/Apartment Renovation]]`. Tabs, paths and chat citations follow the new name. Original quotations stay intact.

Change history lists the affected files. One `Undo` restores the previous name or location, the synchronized heading and related links. `Redo` repeats the operation. Backlink lists and a graph view are outside the first release.

## Attachments and images

Attachments can serve as sources. For example, add a photograph of a whiteboard and ask Codex to record the meeting decisions in the project note. Keep the original in the workspace. A reference in the note lets you check the transcription later.

Keep a PDF alongside its related note, such as `Health/Lab Results.pdf` and `Health/Lab Results.md`. Codex can read the original on request, cite its filename and page when available, and consult it again later. Undoing the extraction leaves the original intact. Space lists PDFs in `Files`. The first release has no PDF viewer, preview or action to launch an external application.

Paste an image or drop it into the editor to save a separate file in the workspace. Dragging an image from `Files` reuses the existing file. Editing mode shows a relative Markdown reference such as `![Whiteboard diagram](board.jpg)`. Reading mode displays the image. Moving or renaming the note, image or a containing folder repairs the path under the same undo rules as [note links](#internal-note-links).

## Tasks

Each Markdown task list item represents one task in its source note. Keep tasks next to the relevant material or in a dedicated note. The same task can appear in several views.

### Creating and grouping tasks

Write a list item with a checkbox and a description. When Codex creates a task, it also writes it to a specific note. Ordinary section headings provide groups. For example, “Apartment” might contain these lines.

```markdown
### Kitchen
- [x] Measure the dishwasher opening
- [ ] Choose a faucet

### Living room
- [ ] Compare TVs
```

The first two tasks belong to “Kitchen” and the third to “Living room”. Moving a task under another heading changes its group. A task without a heading still counts. Checkboxes in fenced code examples do not create tasks.

### Due dates and completion

A task has text, a completion state and an optional calendar date. Space writes one line per task. A valid date goes at the end, as in `- [ ] Choose a faucet 📅 2026-12-25`. An invalid date or a date within the description remains literal text.

In reading mode, use the calendar to set, change or remove a date. The postpone button adds one calendar day to the existing due date of an open task. It is unavailable for completed or undated tasks. Task dates follow the browser's local calendar, even when the VM uses a different time zone.

An empty checkbox `[ ]` means open. `[x]` or `[X]` means completed. Clearing it reopens the task. Changing the checkbox preserves the due date and vice versa. Priorities, separate descriptions, other statuses and completion dates are outside the first release.

### Built-in Tasks view

The [`Open tasks` command](#search-and-command-overlay) opens `Tasks` in the document area under the same rules as a note. Saved variants open from `Files`. No agent is required.

| Filter | Options |
| --- | --- |
| Source | `Entire workspace` or an ordinary folder and all its subfolders |
| Due date | `Today`, `Tomorrow`, `Any date` or `No due date` |
| Status | `Open`, `Completed` or `All tasks` |

Select the period in the heading to change the due date filter. The badge counts loaded tasks. A trailing `+` means there are more results or coverage is incomplete. `Any date` includes undated tasks. Saved filters such as `Today` are relative. Space recalculates them on open, at local midnight and after reconnecting.

Rows are grouped by note by default. Names include the folder when two notes share a title. Each task shows the closest section heading and, under `Any date`, the due date or its absence. The first release also supports grouping by due date or heading. Use `Show all tasks` to reset filters when there are no matches.

Click a task's text to open the note in the same tab and highlight the source line. `Back` restores the filters and scroll position and briefly highlights the task if it still appears in the list.

The checkbox is on the left. An open task with a due date has a postpone button on the right. Either action changes the source line and updates every open view. The notification offers `Undo` and then `Redo`. Use **Save view** on the navigation row to give the current list a filename and choose a destination folder.

For example, postpone “Choose a faucet” in “Apartment” from today to tomorrow. It disappears from `Today`, remains in the list of all open tasks and stays under “Kitchen” in the note.

Codex can use the Space API to find tasks by note, heading, date and completion state, open their source lines and perform the same actions.

### Custom task overview

Suppose each project has a note. To reproduce a familiar overview from Obsidian, ask Codex to build a view for this workspace.

> Collect open tasks from the Projects folder. Show tasks due today, later this week and at other times on one page. Below that, show all open tasks by project, grouped by source note. Save the view in Projects as “@1. Open”.

Open the saved file from `Files`. When a task appears under both “Today” and its project, check it in either place. Space updates one Markdown checkbox, removes both occurrences and offers one undo.

The built-in `Tasks` view ships with filters and grouping. `@1. Open` is an example of a custom view.

## Building a personal knowledge base

Choose which folders to use and agree on organizing rules with Codex. Space assigns no special meaning to an “Inbox” folder. Building a new collection and sorting later arrivals have different effects on the original files.

### First pass through existing materials

1. Put selected notes, exported conversations, email and other files in the workspace. Ordinary Markdown notes participate in search and task lists. You can put old notes under `.space/Sources/` to keep them out of both. Keep original documents in ordinary folders alongside the notes they support.
2. Ask Codex to review the selected material. It proposes a structure using specific examples and asks about choices that matter to you.
3. Refine the rules together. Codex creates folders and writes new, linked Markdown notes. It can combine multiple sources or distribute one source across several topics. For instance, “Trip to Kyoto” might link to `[[Places/Kyoto]]`. The first release has no Obsidian vault importer, plugin migration or legacy link conversion.
4. Review the [change card](#multiple-changes-in-one-assignment). If work stops midway, completed changes remain visible. A retry checks them before creating anything else. The original inputs stay intact throughout.
5. Keep useful sources and [delete](#deletion-and-recovery) any you no longer need after checking remaining references. Space never cleans up the inputs automatically. Previously committed files remain in Git history.

### ChatGPT exports

Place the export files in the workspace, for example in “Inbox”. On request, Codex reads relevant passages and creates or updates Markdown notes. Retaining an export lets Codex consult it again.

For example, ask, “Find our discussion of the Space idea in the export and collect the decisions in a note.” Later, in another conversation, ask, “Check the original discussion for other options we considered.” Codex can recover details omitted from the note.

Exported conversations stay outside [chat history](#chat-history). `Chats` covers only conversations in Space. Notes created from an export appear in ordinary title and text search.

### New materials

Collect new files in a folder and ask, “Organize everything in Inbox.” Adding files alone never starts an assignment. Codex can move incoming notes and link them to existing ones under the agreed rules. It suggests revising those rules when new material does not fit. Ordinary moves and edits take effect immediately. Deletions require confirmation.

### New needs

A conversation can suggest a better way to use the workspace. If you often ask for movie recommendations based on your ratings, Codex might propose collecting the ratings in one place or making a movie picker. You decide whether to adopt the idea.

## Search and command overlay

Open [`Search Space`](./mockup.html#overlay) with its button, `Cmd+K` on macOS or `Ctrl+K` on Windows and Linux. Press `Esc` to close it. Space shows local matches as you type. Searches and commands work without Codex.

`All` is selected initially. Results are grouped under `Commands`, `Notes` and `Chats`. Use the filters to show one group. `Ask Codex` stays at the top and is selected by default. Typing alone never sends text to Codex.

| Goal | Action and result |
| --- | --- |
| [Ask Codex](./mockup.html#ask) | Enter a question and press `Enter` with the first row selected. An empty request is never sent. The short answer appears above the local results, which remain available. |
| Run a command | Click a row or select it with `↑` and `↓` and press `Enter`. For example, `Open tasks` opens the task list. |
| Open a note | Search by title or text. Title matches come first. Select a match under `Notes` to open and highlight the passage. |
| Find a message | Select a result under `Chats` to [open the conversation at that message](#returning-to-a-conversation). |

While the index is building, search and affected task lists show `Indexing… Results may be incomplete.` Available results refresh automatically. Space identifies unreadable files and offers a retry. Local text search is case-insensitive. Ask Codex explicitly to investigate an idea across different phrasings.

External dictation tools can supply text. Built-in voice input and opening the overlay from other applications are outside the first release.

## Working with Codex

Start an assignment in the side chat for an ongoing discussion or in the overlay for a single question or action. Space v1 provides [private tools](../architecture/tools.md) and [workspace skills](skills.md) only to Codex sessions it starts. There is no public Space API.

During a conversation Codex may suggest actions and make relevant edits on its own initiative. Accepted work can continue in the background. Schedules and events such as a new file arriving never start an assignment in this release.

### Connecting Codex

On first use, Space checks for the Codex CLI in the VM. Before connecting, Space explains that Codex can read workspace materials, edit them through Space and send your prompt and relevant tool results to the model. You can review and undo the edits.

Choose [`Connect Codex`](./mockup.html#chat) in Chat. From the overlay, `Connect and ask` connects and sends the current request. The [connection guide](../operations/README.md#codex-in-the-vm) covers installation and sign-in. Credentials stay outside the workspace.

If the CLI is missing, sign-in has expired, usage limits are exhausted or the network is unavailable, Space explains what to do. Notes, tasks, search and history remain available.

### Access to workspace data

Codex can search and read the materials of the current workspace, including selected sources under `.space`. There are no per-file or per-folder permissions for user materials in the first release. Git internals, credentials and recovery data are protected. Codex makes all changes to the live workspace through the Space API.

If personal and work notes are in separate workspaces, asking for today's tasks in the personal workspace returns only personal tasks. Keep both lists in one workspace if you want to query them together.

Reading does not trigger a notification. Space [shows every agent edit and supports undo](#applying-and-undoing-edits).

### Context at send time

Describe the request in your own words. Codex considers the active view, filters, open note, attached selection and explicit mentions at the time you send the request. It can look up more information in the workspace files and conversations.

When you open the overlay from reading mode, the [selected passage](./mockup.html#selection) appears with its source. Remove it with the close button before sending if needed. In [Chat](./mockup.html#selection-chat), the quotation collapses to the note name after sending. Expand it to read the original text.

For example, select the paragraph about Kyoto in a trip plan and ask, “What should I read from my book list before going here?” Codex can identify the destination, find the list and suggest books.

To reference a particular note in [Chat](./mockup.html#mention-chat) or the [overlay](./mockup.html#mention), type `@`, enter part of its name and choose a suggestion. The prompt shows a short name such as `@Apartment`. Only duplicate names need a folder, as in `@Projects/Kyoto`. This shorthand is specific to mentions. [Markdown links](#internal-note-links) always use the full workspace path. Dragging files into the prompt is outside the first release.

### Side chat

Use `Chat` or `Open chat` to open the right panel. Start a conversation or [resume one](#returning-to-a-conversation). Notes stay in the document area. Codex can open materials, show passages and create notes. Each conversation has its own draft and scroll position during the session.

By default, Codex preserves your working context unless asked to change it. For example, while editing a trip plan, ask Codex to gather three Kyoto notes. It opens them in additional tabs and leaves the plan active in editing mode with the cursor in place.

### Long-running assignments

Ask Codex to organize a folder and return to writing an article. [Collapsing Chat](./mockup.html#background) leaves the assignment running. While Chat is hidden, the assignment leaves tabs and panels alone. You can still issue window commands through the overlay.

Chat shows a short status. `Stop Codex` stops further work. `Retry` checks what succeeded before retrying the interrupted step. When the panel is hidden, the `Chat` indicator shows progress or signals a pending question. Click it to return to the conversation.

The service can continue accepted work while the browser is closed, provided the VM and service keep running. A required answer or confirmation pauses the dependent action. On return, open the original conversation for the question, current progress, final answer and [change card](#multiple-changes-in-one-assignment). After a service restart, review interrupted work before retrying.

Completed edits remain available for review and undo even if the assignment stops early. When Space is visible and the conversation is hidden, a notification links to the card.

### One-off overlay requests

A short answer appears in the overlay. An action such as opening a note takes effect in the window. An overlay exchange leaves no conversation in `Chats`. Edits still enter change history.

| Request | Result |
| --- | --- |
| “Open the folder with my trips.” | Space navigates to the folder. |
| “Find the note where I planned my trip to Kyoto.” | Codex finds and opens the note. |
| “Create a packing list for this trip in another tab.” | Codex creates the note and opens it in a new tab. |
| [Mark “Choose a faucet” as complete](./mockup.html#action) | Space checks the box in “Apartment”. The active tab stays visible. The notification lets you open the task, inspect its changed line or undo it. |

When the action and target are clear, Codex proceeds immediately, subject to the usual confirmation rules. A notification offers `Undo` followed by `Redo`. If a question or confirmation is pending, `Search Space` indicates that you can reopen it to respond or cancel.

## How Codex works with notes

### Applying and undoing edits

An agent edit changes saved workspace data. Examples include revising a note, moving an attachment, renaming a folder, completing a task, saving a view or changing an instruction. Space normally applies edits immediately, whether requested directly or initiated by Codex during a conversation. [Deletion requires confirmation](#deletion-and-recovery).

Search, reading, opening notes and temporarily filtering a list produce no edit notifications or change history entries. The same applies to automatic tab snapshots and chat transcripts. Saving filters to a view file or writing conclusions to a note counts as an edit.

| Where the assignment runs | How Space shows the change |
| --- | --- |
| Chat, with the original conversation visible | A card shows the affected item, change and `Undo` action. |
| Chat, with the conversation hidden | The card stays in the conversation. A notification offers undo and a link to the card. |
| Overlay | A notification shows the result, such as `Completed “Choose a faucet”`, and offers `Undo`. |
| Browser disconnected or closed | The service retains the change and undo state. On return, Space shows the card in the original conversation or delivers the overlay notification. |

Space builds cards and notifications from the changes that actually succeeded. Open either to inspect the details. `Redo` becomes available after `Undo`. Once a notification closes, [change history](#change-history) still supports review, undo and redo.

**Space guarantees that every agent edit is recorded, visible to the user and reversible.** If Space cannot preserve the history, the information needed for undo or a reliable way to show the result, it withholds the edit. The guarantee covers every supported write path and survives interruptions. It applies regardless of agent instructions and reply text. When later edits make a reversal ambiguous, Space [preserves the current content](#change-history).

### Multiple changes in one assignment

When organizing the inbox, Codex proposes a plan in an ordinary message, links to notes and asks questions. Space groups completed operations for that assignment in a [change card](./mockup.html#changes). Other assignments have their own cards.

> **Organized “Inbox”**
>
> 3 files moved · 2 notes updated
>
> **View changes** · **Undo all**

`View changes` expands the list of affected files. Follow a link to open a note. Inspect the old and new locations or the edited text. `Undo` reverses one change, including any associated link repairs. Its row stays in the list with the label `Undone` and the action `Redo`.

`Undo all` reverses the remaining changes for the assignment. Group redo restores only the changes successfully undone together. After all five changes are undone together, the button reads `Redo all`. If you first undid one move individually, `Redo 4` brings back only the other four. The first move remains `Undone`, even after reopening Space.

### Recording decisions during a discussion

Agree on an outcome at the start of a discussion. For example, “Let's discuss the product. As we go, record agreed decisions in the project description.”

Codex creates or updates the agreed note during the conversation. A link under the chat heading pins the destination. Browsing other materials leaves it in place. Each recorded decision appears in Chat with a link to the edit and `Undo`. In the [navigation discussion](./mockup.html#brainstorm), Codex writes to the “Navigation” section of “Space Overview”.

### Deciding whether to save an answer

Ask, “Which books on my list would be good for a trip to Kyoto?” Codex can reply in Chat or open a temporary view in another tab with a Markdown report or an interactive selection.

Reading the answer leaves your notes unchanged. To keep it, ask in Chat, [“Save this to a note.”](./mockup.html#save-answer) Codex asks where to write if the destination is unclear. The resulting card links to the note and supports `Undo` and `Redo`. The saved text starts collapsed when you requested the edit. Chat has no separate button for saving answers.

The note captures a specific selection and the reasons for it. To revisit a selection that follows changes to the reading list, [save a view](#saving-a-view) with `Save view`.

### Citing sources in replies

The default instructions include this guidance.

> When answering a question using the user's materials, put a link to the source next to the relevant part of the answer whenever possible.

You can change this instruction. A citation can open a note, jump to a passage or show a particular chat message. For an original document, cite the filename and page when available. [PDFs](#attachments-and-images) remain available for follow-up questions without an in-app viewer.

For example, ask, “Which books did people recommend to me in the past year?” Next to a title, Codex can link to both the reading list entry and the message discussing the recommendation. You can check who suggested it and why.

### Edits initiated by Codex

During a conversation you might mention a film you saw, a book recommendation or a new direction for an old idea. Codex may update relevant notes as part of the discussion. For [these edits](./mockup.html#agent-update), the card immediately shows the note, location, original passage and exact change.

For example, while planning a trip, mention that a friend recommended a book about Kyoto. Codex updates the itinerary and adds the recommendation to “Reading List”. Use `Undo` beside the new line to remove just that recommendation and keep the itinerary edits.

## Change history

Space keeps one local history of workspace changes, including file and folder creation, edits, renames, moves and deletions. The [workspace Git repository](../architecture/design.md#one-git-repository) stores the versions. Space presents a timeline and handles commits automatically. No manual versioning or branch management is required.

The timeline includes saved versions from the user and Codex. Each assignment with edits has one expandable entry. Inspect or undo an individual change or all changes in that assignment.

[`Change history`](./mockup.html#change-history) opens in the active tab. `Back` returns to the previous document. `All notes` covers the workspace. Select a specific note to narrow the list. Each entry shows the time, affected files and origin when known, such as `You` or `Codex`.

Expand an entry to review changed lines, paths and related links. `Undo` reverses a change and `Redo` reapplies it. In the first release you can also open a complete earlier file version and compare it with the current one.

[Tab navigation](#tabs-and-navigation) and [conversations](#chat-history) have their own histories. Automatic tab snapshots and transcript saves create no entries in `Change history`. Transcript updates do appear in Git.

When you edit a file in another application, Space records the versions it observes. Intermediate versions between observations may be unavailable. The [agent edit guarantee](#applying-and-undoing-edits) applies to all writes by the integrated Codex.

Undo from Chat, a notification or history has the same effect. Suppose Codex adds a book recommendation in the morning and you write a review in the evening. Undoing the morning edit removes the recommendation and keeps the review. If Space can no longer identify the edited passage unambiguously, it preserves the current text and marks the change `Kept`. Undo also keeps a newly created folder if it now contains unrelated files. A group redo restores only the changes that the group undid. Whole-workspace rollback is outside this release.

## Chat history

Chat history contains full conversations from the current workspace's side chat. Space saves them as Markdown under `.space/chats/`. They remain available with the folder hidden or Codex disconnected. Conversations stay out of the note list. One-off overlay requests and [ChatGPT exports](#chatgpt-exports) stay out of chat history.

Conversations, including quotations, are committed to the workspace repository. Anyone with read access to a synchronized copy can read the committed messages. Space commits locally. You control any remote and decide whether to push. Keep credentials and other secrets out of messages.

### Returning to a conversation

[`Chat history`](./mockup.html#history) opens a list in the side panel. Each saved conversation shows its title, a preview of the last message and the latest assignment date when available. Choose a conversation to continue it. Search is part of the [shared overlay](#search-and-command-overlay).

Message text is searchable by default. Choose a result under `Chats` to open the conversation, scroll to the message and highlight the match. The arrows move between matches and a counter shows the current position. `Results` returns to the previous query, filter and selected row. Use **Copy message link** and paste the link in a note. Opening it returns to the original message even after a workspace copy.

### How Codex uses chat history

In a new conversation, Codex can search earlier discussions and read the original messages through the Space API. You do not need to remember the title or open an old conversation first.

Ask, “Why did we decide to keep personal and work notes in one folder?” Codex finds the discussion, checks it against the current notes and cites the message explaining the choice. If the participants only considered that option, Codex says so.

### Turning conversations into notes

Codex can record decisions at your request or on its own initiative in line with workspace instructions and skills. The note holds the current outcome. Chat history preserves the discussion and rejected alternatives.

A year later, you might decide to keep a list of product ideas for the first time. Ask Codex to find them in past conversations. It gathers relevant passages, proposes a structure and helps create notes with links to the original messages.

### What carries over between conversations

Preferences and agreements can live in ordinary Markdown notes. You and Codex decide what to record and when to consult those notes. Put the rules in instructions and skills. Space has no separate agent memory store.

For example, ask Codex to include only agreed decisions in final project documents. It can record that convention for the next discussion. You can read, change or remove it in any text editor. The notes remain available if you change tools later.

## Technical decisions

The [architecture overview](../architecture/README.md) explains how Space v1 works. The [release report](../../backlog/vwht-release.md#outcome) records the results and limits of testing on one VM.

| Topic | First-release decision |
| --- | --- |
| [Launch](../architecture/design.md#running-space) | A local Linux VM serves one configured workspace to the host browser through a forwarded port. |
| [Agent connection](../architecture/design.md#codex-integration) | Space starts Codex App Server in the VM and provides private tools. The built-in workspace features work without the CLI. |
| [Large workspaces](../architecture/design.md#search-at-the-expected-scale) | Rebuild a local in-memory index from files. Return excerpts, source references and coverage information. Codex retrieves additional context as needed. |
| [Workspace files](../architecture/design.md#data-ownership) | Use full workspace paths for note links, a calendar suffix for task dates, separate Markdown view settings and a local tab list. |
| [Version history](../architecture/design.md#one-git-repository) | Use the workspace's Git history and record individual changes and assignment membership. Undo preserves later work. |
| [Agent edits](../architecture/design.md#agent-file-access) | Route all writes through Space, record completed operations and retain the information needed to show and undo them after interruption. |

## Long-term vision

Space could become the main place to plan a day, manage projects, research and discuss ideas. Users could connect their own information sources and gradually build the tools that fit their lives.

| Need | Possible future experience |
| --- | --- |
| Manage books, films and shows | Add a recommendation and ask an agent to find the cover, rating and similar works. |
| Keep a health history | Arrange years of lab results and discharge summaries on a timeline and open the original documents. |
| Automate inbox cleanup | Run a skill when a file arrives in a folder or on a schedule, such as once a week. |
| Follow through on a commitment | Turn a Telegram message into a task in the right note and add it to the calendar on the agreed date. |

Future releases could offer a folder picker and recent workspaces, [split panes and named layouts](#future-window-layouts), and a choice of agents. An external agent could use the same actions and edit guarantees if Space later exposes an integration for it. These are exploratory directions.

Messaging, email, contacts, calendars and external task trackers are other possible sources. In the first release, you add files yourself and ask Codex to process them.

The long-term goal is to preserve a lifetime of personal history. Years later, you should be able to revisit original materials, discussions, decisions and results even if the tools and agents have changed.
