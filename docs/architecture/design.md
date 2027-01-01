# Space technical design

This design describes how [Space](../product/README.md) works. Start with the [architecture overview](README.md), [agent tools](tools.md) or [skills](../product/skills.md) for a shorter guide. The [release report](../../backlog/vwht-release.md#outcome) documents the implemented build and its verification limits. The [interactive prototype](../product/mockup.html) uses simulated data.

[Scope](#scope-and-constraints) · [Technology](#technology-stack) · [Deployment](#running-space) · [Files](#data-ownership) · [Search](#search-at-the-expected-scale) · [Git](#one-git-repository) · [Tabs](#tabs-and-navigation) · [API](#workspace-model-and-api) · [Views](#interactive-custom-views) · [Codex](#codex-integration) · [Background work](#background-assignments)

## Scope and constraints

Each running instance of Space serves one workspace. The user selects an ordinary folder accessible to the Linux VM at startup. The folder can be empty or already contain materials. The user can read and edit Markdown and CSV files, follow links, manage attachments and tasks, save views and search without an account, internet access or an agent. The host browser needs a working connection to the VM over the forwarded local port. The interface uses English. User content keeps its original language.

The user owns the workspace. A complete copy includes `.space` for Space data and custom view code and `.git` for history. Notes, saved views, transcripts and agent guidance use Markdown. Workspace settings, local navigation and recovery state use JSON. Git commits describe operations and completed assignments. Custom view code lives in separate HTML, CSS and JavaScript files. Imported originals and attachments keep their source formats. Saved views describe how to work with current data. Notes, CSV files, file previews and views open in a [single row of tabs](#tabs-and-navigation).

### Scenarios that drive the design

| Scenario | Observable result | Recovery check |
| --- | --- | --- |
| [Build a new knowledge base](#building-a-new-knowledge-base) | Codex writes new notes from the supplied materials. After review the user can delete old notes and keep original documents alongside the new notes. | Stop midway, reopen Chat and retry without duplicating notes. Verify the inputs remain available through review. After deleting the old notes, check the new notes, links and retained documents. |
| [Use a document again](#documents-and-images) | The user keeps a PDF alongside their notes. On request, Codex reads the original and writes selected information to a Markdown note. The user can check the original from `Files` or follow a citation directly to a page. | Reopen the workspace and ask about a detail omitted from the note. Verify Codex can consult the same file. Undo the note edit and check that the original file is unchanged. |
| [Organize an inbox](../product/mockup.html#chat) | After the user answers the agent's question, the service moves files and edits notes even if the browser closes. On return, `Files` shows the new structure and the original conversation contains a [change card](../product/mockup.html#changes) for the assignment. | Reopen Space in a fresh tab. Undo one move, use `Undo all`, reopen Space again and use `Redo 4`. The first move stays undone. Also test stopping midway and inspecting only the completed changes. |
| [Work through daily tasks](../product/mockup.html) | Postponing a task changes its Markdown line. The task disappears from `Today`. Switch to the source note tab to see `Tomorrow`. Every occurrence in a custom view reflects the same change. | Undo restores the date. Open the source line from `Tasks` and go back to the same filters and scroll position. With the VM running and internet disconnected, reopen the saved view against the latest notes. |
| [Record decisions during a discussion](../product/mockup.html#brainstorm) | Browsing another note leaves the agreed target in place. Each recorded decision links to its change. [Search](../product/mockup.html#overlay) can reopen a specific message and return to the same results. | Undo a decision without losing subsequent writing. Reopen the workspace after restarting Space and continue the conversation with Codex. |

### Invariants for changes

- The editor, views and main agent use [one file contract](#one-file-contract). Its [compatibility policy](decisions.md#2027-01-01--specify-one-file-contract-for-the-core-api-and-sdk) applies to callers, built-in views, examples, fixtures, tests, error messages, agent guidance and documentation.
- Every user action in Space has an equivalent in the [internal Space API](#space-api-and-visible-results) available to the integrated Codex. Access through Space is confined to the current workspace. Required human decisions stay with the user.
- Every Codex edit to permanent data requires durable history, the information needed for undo and a reliable way to show the change. If Space cannot preserve these, it must withhold the edit. The [guarantee](../product/history.md#applying-and-undoing-edits) applies even after an interruption. A visible client receives updates immediately. When the browser is absent, the service saves the result for display on return.
- The only irreversible action is explicitly instructed [temporary cleanup](#temporary-inputs). It can remove only verified, processed copies inside the root `Incoming/` folder.
- Codex edits, including deletions, apply immediately. When the user deletes a note, file or folder in the interface, Space asks for confirmation. This includes deletions caused by manual undo or redo. Moving or renaming an item and repairing its links form one undoable change.
- A [custom view](#view-runtime-and-space-api) can read live data as soon as it opens. Every write from the view must originate in an explicit user action or a specific action invoked by Codex. Opening, restoring or refreshing a view leaves workspace content unchanged.
- Chat, notifications and [Change history](../product/mockup.html#change-history) expose the same undo state. Preserve later edits. If the original fragment cannot be located unambiguously, keep the current content and mark the change `Kept`.
- Record observed versions from other editors. Intermediate versions created between observations may be unavailable. Tab navigation, panel changes and automatic chat persistence stay out of change history.
- Chat history belongs to the workspace. One-off overlay requests and ChatGPT exports stay outside it. Codex can consult a retained export again.

### Scope beyond the demo

The [prototype](../product/README.md#interactive-prototype) uses simulated data. Space serves one configured folder and shows one document or view at a time. `Files` and `Chat` are independent side panels. The app supports custom views in tabs, grouping tasks by date or heading, local attachments and images, historical text versions and Markdown comparisons without the Codex CLI.

The user starts assignments from [Chat or Search Space](../product/codex.md). Only Codex sessions started by Space receive the [private tools](tools.md). Opening a folder or adding files never starts an assignment.

Users select the [sources for a knowledge base](../product/knowledge.md) themselves. Space reads Markdown directly and provides no Obsidian vault importer, legacy link resolver or plugin migration. It preserves [existing Git history](#one-git-repository).

## Technology stack

Use TypeScript across the Node.js service, web interface and Space SDK. Share the definition of each action, its argument and result schemas, workspace-relative references and Markdown parsing rules. Validate incoming requests at runtime. The service owns file writes, Git, the search index and Codex processes.

| Component | Responsibility |
| --- | --- |
| Node.js | Run a single application service in the VM. Serve the built assets, handle the Space API, observe files and supervise assignments. |
| [React and Vite](https://react.dev/learn/build-a-react-app-from-scratch) | React renders the window, tabs, chat, cards and view host. Package the [Vite production build](https://vite.dev/guide/build.html) and SDK assets with the service for offline use. |
| [CodeMirror 6](https://github.com/codemirror/lang-markdown) | Edit the Markdown source, show link suggestions, track selections and apply targeted changes. Reading mode uses the shared Markdown rules. |
| [Node.js SQLite](https://nodejs.org/api/sqlite.html) | Keep the derived index in memory. Put parsing and synchronous SQLite work on a dedicated [worker thread](https://nodejs.org/api/worker_threads.html) so searches and rebuilds leave the main server loop available. |
| Git CLI | Use the workspace repository for commits, comparisons and recovery. Invoke Git with separate arguments and explicit workspace paths. |
| [Codex App Server and MCP](#codex-integration) | The installed CLI runs assignments. Space manages their lifetime, supplies private tools and renders the conversation in React. |
| [Custom views](#interactive-custom-views) | Run HTML, CSS and JavaScript inside isolated frames. The shared SDK includes optional components. A saved view needs no TypeScript compiler or build server. |

**Browser connection.** Space uses same-origin HTTP for the UI, data requests, file transfers and actions. Use one [WebSocket](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API) per open browser window on the same port for streamed replies, progress, change events and window commands. Bind a window ID and a workspace session ID to each connection. After a disconnect, reconcile with a fresh server snapshot before resuming live updates. Keep the application service independent of browser connections.

Validate the forwarded host and [browser origin](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html#origin-header-validation) on connection. Require the active browser session on mutations and socket upgrades. Reject direct requests from opaque frame origins. Resolve API paths relative to the configured root, reject escapes through links and protect Git internals and recovery records. Serve specific resources by reference. Keep the raw workspace outside the static web root.

## Running Space

The user starts Space manually inside a local Linux VM, forwards one port to the host's loopback interface and opens the forwarded address in a regular browser. The service in the VM serves both the web interface and the Space API on that port. Bundle the interface assets with Space so the local workflow works without internet. No desktop launcher or native host installation is required.

```mermaid
flowchart LR
    subgraph Host[Host computer]
        Browser[React UI and CodeMirror 6]
        Port[Forwarded local port]
        Browser <--> Port
    end
    subgraph VM[Linux VM]
        Server[Node.js serving Vite assets and the Space API]
        Core[Space API for workspace and window actions]
        Work[Assignment service]
        Agent[Codex App Server]
        Tools[Private Space MCP tools]
        Folder[Workspace files including .space]
        Index[Worker thread with in-memory SQLite]
        Repo[Single Git repository at the workspace root]
        Server <--> Core
        Core <--> Work
        Work <-->|JSON-RPC over stdio| Agent
        Agent <-->|Tool calls and results| Tools
        Folder -->|Direct read only| Agent
        Tools <--> Core
        Core <--> Folder
        Folder -->|Initial scan and changes| Index
        Core <-->|Queries and results| Index
        Core <-->|Git CLI| Repo
    end
    Port <-->|HTTP and WebSocket| Server
    Agent <-->|Model requests| OpenAI[OpenAI]
```

The browser renders views, reports interaction state, sends user actions and applies window commands. The service resolves paths in the VM, reads and writes workspace files, runs searches, manages history and starts Codex in the VM. The browser does not need a local checkout of the workspace.

### One workspace per instance

The startup path identifies the workspace itself. For example, starting Space with `~/notes` makes `~/notes/Projects` a folder inside that workspace. To use another workspace, restart the service with a different path. The Space API cannot select another root.

On [first launch](../product/workspace.md#first-launch), the browser opens the configured workspace directly. The footer in `Files` shows the folder name and opens [Settings](../product/workspace.md#settings).

| Situation | Expected behavior |
| --- | --- |
| First start with an existing writable directory | Reuse the repository rooted here or initialize Git in this directory. Initialize missing `.space` files and establish the [initial versions](#one-git-repository) without rewriting existing notes. Start with no tabs and `Chat` closed. Show `Files` when the window is wider than 989 px. Enable `Open note` once notes are available. |
| Restart or browser reload | [Restore tabs and panels](#restoring-tabs) and select the last active tab. Load the current file tree, conversations, assignment status and change cards from the service. Background results remain available regardless of the active tab. |
| Missing, inaccessible or invalid workspace path | Report the path and cause at startup. Let the user correct the path or mount. Never fall back to another folder or create a new workspace at a mistyped path. |
| A browser reconnects after the service restarted with a different folder | Discard the old session binding and require a fresh load. Reject stale actions, even if a note has the same relative path in both folders. |

### A task action across the VM boundary

For example, when the user postpones “Choose a faucet”, the browser identifies the task and requests a one-day change. The service checks the current source, edits the [due date in Markdown](#tasks-in-markdown) and records the change. The result updates the open note, every matching task list and the Undo action. If the browser loses its connection before receiving the result, it must reconcile with the service before repeating the action. Blindly retrying could postpone the task twice.

## Data ownership

### Portable Markdown workspace

The workspace folder is the source of truth. Space uses ordinary text files for user documents and structured state. Keep paths relative and the workspace usable offline. Space treats Markdown as data. It never uses Markdown as a source of executable code, including code blocks in notes and conversations. Historical file contents live in [Git objects](https://git-scm.com/book/en/v2/Git-Internals-Git-Objects). A previous note can be read through Space or Git.

| Material | Ownership and portability |
| --- | --- |
| Notes and tasks | Each note is an ordinary Markdown file. A [task](#tasks-in-markdown) uses a checkbox and an optional `📅 YYYY-MM-DD` suffix. |
| [CSV files](#csv-files) | The editor and views read and write ordinary delimited text in place. |
| Saved view settings | Each saved variant has its own readable Markdown file alongside the notes. The filename supplies the name. The file records the implementation ID and settings, including sources and filters. |
| [View definitions](#view-files) | Space ships Tasks and Knowledge Graph. Each view keeps its metadata in `view.md` alongside HTML, CSS and JavaScript. Git tracks custom implementations in `.space/views/<id>/` and named variants in ordinary folders. |
| Workspace settings | Track folder icons and optional [model choices](#model-selection) for Chat and Search Space in `.space/settings.json`. A folder move updates its icons and links in the same commit. |
| Instructions and skills | Track optional preferences in `.space/instructions.md` and procedures in `.space/skills/<name>/SKILL.md`. [The core](../../guidance/instructions.md) stays in the installation. |
| [Open tabs](#restoring-tabs) | Keep the ordered list of tab targets and the active position in `.space/tabs.json` on the VM. The file is local to this workspace copy. |
| [Side panels](#restoring-tabs) | The browser stores visibility and preferred widths per origin and workspace in `localStorage`. |
| Conversations | Track the full side-chat transcripts as Markdown under `.space/chats/` in the workspace repository. Preserve stable conversation and message IDs, quoted selections, citations and references to change cards. Exclude one-off overlay exchanges and imported ChatGPT exports from chat history. |
| [Assignments](#background-assignments) | Track `.space/assignments/<id>.json` while a request is in progress or available for retry. Store its completion in the final commit. |
| Change records | Each committed Space edit has a JSON record in its Git commit. It carries the operation identity, affected paths and details needed for individual and grouped undo. |
| Local recovery | Exclude `.space/pending/` from Git. Keep pending note and CSV text, the write journal and partial assignment output here until resolved. |
| File versions | One `.git` at the workspace root holds the version history. Space and the user share the same branch history. Git internals are excluded from the workspace tree, content search and agent tools. |
| Inputs and attachments | Keep originals in place during analysis. New [editor uploads and web downloads](#documents-and-images) keep their original bytes under `.space/attachments/YYYY-MM/`. The user chooses which files to delete. |
| [Search and task indexes](#search-at-the-expected-scale) | A SQLite database in the service's memory is rebuilt from workspace files on every service start. No index file enters the workspace or Git. Losing the index must never lose a task, conversation, version, link target or undo action. |

Users may configure a private remote and synchronize the branch themselves. Space makes local commits. Preserve the commit messages and full history to retain undo and assignment results. Remote configuration, pulls and pushes remain under user control. Work without a network or remote must be possible.

**Portability check.** With pending writes complete and the service stopped, copy the folder including `.space` and `.git` to a different path in a fresh VM. Open it from a fresh browser without the previous machine's caches. Verify tab order and selection, note links, a saved task view, a conversation with citations, a previous file version and selective undo. In a separate full clone, verify that a user can search old messages, follow a citation and inspect an existing change card before signing in to Codex. Local-only files require a folder copy.

### Temporary inputs

Reserve only the root `Incoming/` for copies whose originals the user keeps elsewhere. Set a local Git exclusion before the first baseline. Skip this tree independently during capture and recovery, normal writes, moves and link repair. Flag a conflicting root entry, a tracked or staged path or an ineffective exclusion and block cleanup. Leave earlier commits intact. A nested `Events/Incoming/` follows ordinary rules.

**Files** shows the folder only while the workspace tree contains a file anywhere under it. The folder carries a **Temporary** label and offers read-only previews. Omit temporary paths from note, CSV, link, view and task sources and from automatic request context. A full backup includes the inputs and progress. A clone carries saved selections and ordinary Chat text. Opening a file starts no model work.

In the [gallery workflow](c4/README.md#how-incoming-files-become-a-gallery), paginate metadata and identify each file by device, inode, modification and change times and size. Scripts can stream any readable regular file. [Image preparation](tools.md#codex-capabilities) privately streams a verified original or selected script output into the CLI mount for this attempt. The model sees images explicitly viewed. Processing and selection belong to the request or skill.

For [a PDF assembled from scans](c4/README.md#how-a-script-saves-a-pdf), the main agent captures each scan reference and any destination version before processing. Space serializes [saving the result](#saving-a-whole-file) and cleanup per assignment. Keep the input mapping, pending saves and receipts in [local assignment records](data-model.md). Only the destination, saved revision and operation metadata enter the change record. Use neutral operation IDs to avoid recording input paths in Git.

On retry, reconcile pending saves against Git. A successful rebuild under a new operation ID resolves a pending save for the same assignment, destination and set of Incoming revisions, even if the output bytes differ. At each destination, the latest applied save covers only the input versions it declares. Retain any earlier inputs it omits.

[Permanent cleanup](tools.md#temporary-copies) requires a separate instruction from the user or an applicable skill. Codex marks processed revisions and declares shared results. Space requires `requested: true` and verifies each associated output and shared result against its applied change, the working file and HEAD. Pending saves, missing evidence and drafts block cleanup. If a shared PDF fails verification, keep all its scans. Independent successful sets remain eligible.

Recheck the attempt and each processed revision before removal. Claim an entry by rename into the excluded pending directory and verify its identity before unlinking it. On interruption [recover to an empty slot](../operations/README.md#incoming-conflicts-and-recovery) or preserve both entries for manual review. There is no automatic purge, trash or undo.

### Folder visibility and search

Users can put retained sources in ordinary folders. Markdown notes and their checkboxes in an ordinary folder participate in note search and task lists, even when Codex uses them as input.

Exclude the root `.space/` tree from the ordinary note, CSV and task indexes, including its user-created subfolders. The [folder visibility command](../product/mockup.html#space-folder) changes only the file tree. Showing `.space` leaves search results and task lists unchanged. Hiding it preserves open tabs and edits. Recognize `*.view.md` as view settings in ordinary folders and omit those files from note and task results.

The [overlay](../product/search.md) searches actual Space messages separately under `Chats`. Change history and settings also remain available through their own features. Codex can read a folder such as `.space/Sources/` directly when the user requests it. That name is an example. Space never needs to index those files as notes to process them.

**Check.** Move a note with a unique phrase and a checkbox from an ordinary folder into a user-created subfolder under `.space/`. The phrase and task should disappear from `Notes` and `Tasks` even with the folder visible. Move it back and verify both reappear once. Verify an existing chat message remains searchable throughout.

### Building a new knowledge base

1. The user places previous notes and other selected materials in the workspace. For example, old notes can go in a subfolder of `.space/` to keep them out of [note search and task lists](#folder-visibility-and-search). Documents can go directly beside the notes they support. Starting Space or adding files does not trigger an agent run or rewrite the files.
2. On the user's [first request](../product/knowledge.md#first-pass-through-existing-materials), Codex reads the selected materials and illustrates a proposed structure with examples. The user can refine the organizing rules in Chat.
3. Codex creates folders and writes complete new Markdown notes through the [Space API](#space-api-and-visible-results). It can combine material from several sources into one note or split one source across topics. Write [new links](#internal-note-links) between the resulting notes and reference existing documents in place. Keep the inputs unchanged for review.
4. Space records the changes under the assignment and shows the actual results in a change card. A retry reconciles completed writes with the current files. Undo applies to the created items under the usual [selective undo rules](#selective-undo-and-redo). Preserve unrelated files added later to a newly created folder.
5. The user reviews the result. Inputs stay in place unless the assignment calls for removal. The user can then [delete](../product/workspace.md#deletion-and-recovery) selected files or a folder in Files after reviewing remaining references, or ask Codex to remove them. The same choice applies to [ChatGPT exports](../product/knowledge.md#chatgpt-exports). Space assigns no retention flags and runs no automatic cleanup.

For example, Codex can use two travel notes and a ChatGPT export to write `Projects/Trip to Kyoto.md` and `Places/Kyoto.md`. The first links to the second with `[[Places/Kyoto]]`. The old folder layout and links impose no constraints on the new notes. A later [inbox assignment](#organizing-the-inbox) can move incoming files and update existing notes according to the user's instructions.

### CSV files

An [editable CSV](../product/workspace.md#edit-csv-files) is an ordinary workspace file outside `.space/`. The browser opens the table from a complete, revision-checked UTF-8 preview up to 1 MiB. The table and plain CodeMirror source share a draft and local undo history across tabs for that path. The grid renders visible rows and columns. Binary data and truncated text stay in preview. An invalid table opens in the source editor. Applying Markdown heading, link or indexing rules to CSV would change the meaning of its data.

The [shared parser](../../shared/csv.ts) treats the first record as a header and counts its unquoted commas and semicolons to infer the separator. Ties use comma. Keep values as strings, including repeated or empty headers. Limit tables to 1,000 columns and 100,000 fields including the header. Require equal record widths. Preserve the UTF-8 byte order mark, original field spelling and record endings where possible. Quote changed fields when needed. A source edit can change the structure or repair a broken file.

A [view](../../sdk/README.md#csv-files) reads a table with `csv` and publishes one `editCsv` action. It can insert or delete a data row or update one or more cells in one row. The SDK maps exact header names to original column positions and retains the source row and revision through sorting and filtering. Required names must occur exactly once. Other columns may appear in any order.

The host checks the invocation and limits the operation to ordinary CSV paths. The service verifies the file revision and all positions before committing the change. An empty change list, duplicate target column, invalid value or stale revision rejects the whole update. One undo covers every changed field. Use `replace` for an explicit whole-file change, including a different header. A file can be stored even when it exceeds the table limits. No persistent row identifier is required.

The [CSV link resolver](../../shared/csv-links.ts) treats an entire data cell beginning with `./` or `../` as a literal file path relative to the table. Reject paths outside the workspace and service paths other than `.space/attachments/`. Navigation, [Codex link checks](tools.md#editing-csv-files), deletion previews and repairs use this rule. Check current targets on disk independently of the note graph. When the source or target moves, repair verified fields in the same commit, preserving unrelated cells and an explicit prefix. A repair that exceeds the table limit prevents the move.

### Documents and images

**[File previews](../product/workspace.md#read-files).** Files, local Markdown links and published view actions use the same tab navigation. Resolve links from the note folder or from the workspace root in Chat. Keep embedded images inline. Open preview files without creating a Markdown buffer. Only the active preview requests content, keyed by path and tree revision. Invalidate stale results when the file changes or the reader leaves. Previews add no task, search or history records.

The browser-only `preview` action requires the workspace session and standard path checks. Bound reads on the service. Check the content revision for a complete read and the tree's file identity for a truncated read. Limit UTF-8 text to a 1 MiB prefix ending on a complete character. Display code literally. Limit supported raster images to 20 MiB and show metadata for other binary files. The [view SDK](../../sdk/README.md#reads) accepts image paths and checks the format and size before returning bytes.

The user can keep `Health/Lab Results.pdf` beside `Health/Lab Results.md`. These are independent files. When asked, Codex reads the original in the VM and writes the requested details into the note. It can cite the filename and, when available, the page. A later request can refer to the same original. If the file cannot be read, report the limitation and keep it untouched. Removing the note or undoing the extraction leaves the PDF intact.

**PDF reader.** The active tab loads PDF.js and a matching worker on demand. The service checks the revision and the 32 MiB limit before returning the original PDF bytes. The browser renders visible pages and a selectable text layer using [local fonts, character maps and JavaScript decoders](../operations/README.md#offline-pdf-reader). PDF scripts, external actions, forms and editing are disabled.

Apply the [document and image limits](../product/workspace.md#read-files) and cap each base page canvas at 8,388,608 pixels. PDF.js can also render a detail canvas for the visible area at device resolution. Keep the reading position and zoom per navigation entry in memory. Release the worker and canvases when leaving a PDF.

In [local Markdown links](../product/notes.md#attachments-and-images), resolve the path separately from a one-based `#page=N` fragment. Open the first page for a whole file. Report invalid pages and unavailable sources. Preserve the fragment through moves and undo. The [document tool](tools.md#working-through-a-folder) independently extracts text from PDF pages and UTF-8 files. [Photos and image-only pages](../product/notes.md#attachments-and-images) need separate transcription.

On paste or drop from the host, the editor chooses `.space/attachments/YYYY-MM/` using the browser's local month. It requests [automatic naming on collision](tools.md#space-actions) and links to the path returned by `pasteImage`. The service checks the current tree, creates missing folders and records the image in Git. Dragging an image from `Files` reuses its existing path.

For a requested web attachment, the main agent can [supply a public HTTPS URL and filename](tools.md#saving-a-web-attachment). The service checks history before making a [restricted request](../operations/README.md#public-attachment-downloads). It rechecks the active attempt and saves the file using the same monthly folders and collision rules. The `downloadAttachment` record contains the saved path and a digest covering the URL, filename and assignment. A retry can recover the result even if the source has changed online. A separate note edit can cite the source.

Store a standard Markdown image reference relative to the note. Moving or renaming the note, image or containing folder repairs affected paths in one undoable operation. Removing a reference leaves the file intact. Reading mode resolves images even with `.space` hidden. A view can request a supported image in an ordinary folder or `.space/attachments/` directly by workspace path. Other `.space` paths remain outside that query.

### Editing and reading Markdown

Open an existing note in reading mode and a new one in the source editor. Retain the same document buffer and selection when switching modes. Share one current buffer across tabs showing the same note, with individual cursor and scroll positions. Reading mode supports links, quotations, checkboxes and dates. Use CodeMirror for editing the actual Markdown.

**Markdown parsing.** Space uses [mdast](https://github.com/syntax-tree/mdast-util-from-markdown) with [GFM task lists](https://github.com/syntax-tree/mdast-util-gfm) and Space extensions for note links and due dates. Derive reading-mode controls, headings, links and task locations from the same source ranges. Patch the relevant ranges and preserve untouched text, whitespace and line endings.

**[Mermaid diagrams](../product/notes.md#mermaid-diagrams).** Only the note reader renders code fences tagged `mermaid`. It loads the bundled renderer in a [Web Worker](https://mermaid.js.org/config/web-worker.html) on demand and displays the SVG as an [image](https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_as_an_image). Generated markup stays outside the page DOM. Failed or timed-out blocks show their source. Keep all other code examples and raw HTML inert. The editor, search, Chat and history use the original text.

Apply the [heading and filename rules](../product/notes.md#filenames-and-headings) when leaving the first H1. If its previous text matched the filename stem, validate the proposed name and save the rename with link repairs in one operation. Use the same rule in reverse for a rename from `Files`. Keep independently named headings unchanged. Skip heading synchronization for personal instructions and skills because discovery relies on fixed filenames. While a synchronized heading is pending, autosave body edits with the last accepted heading. An [invalid name](../product/mockup.html#heading-conflict) stays out of the file and history. Cancel or blur restores just that line.

**Save behavior.** Write an existing note after a second of quiet or about two seconds of continuous typing. Blur and Ctrl/Cmd+S flush to disk. Leave the path and read/edit toggle in place. Routine writes and automatic versions stay silent and preserve any existing Undo notice. Show a persistent Retry action on failure and Compare on conflict. Keep newer keystrokes while a write is in flight. Refresh clean buffers, search, tasks, links and views from disk.

**Finishing an edit.** Before closing the edited Space tab, changing documents, opening history in its place or switching to reading mode, flush and finish the last accepted write, even if the buffer already matches disk. Keep the note open on failure. Distinguish a failed disk write from a delayed [Git version](#version-boundaries).

**Connection loss.** Keep unacknowledged text in the browser, show connection guidance and warn on exit. On reconnect, check the operation against pending writes and history and compare revisions before retrying. Offer comparison if disk changed independently. Closing the browser before a write reaches the VM can lose unsent text. The service continues to record accepted writes while the browser is away.

### Internal note links

The [editor](../product/notes.md#internal-note-links) and Codex write the full path from the workspace root without the Markdown extension. For example, `[[Projects/Apartment]]` appears as `Apartment` in reading mode. Moving the workspace to another absolute path leaves the link valid. The [link suggestions](../product/mockup.html#links) show the folders of notes with matching names.

Resolve each link by its exact workspace path. `[[Apartment]]` points only to `Apartment.md` at the root. If that file is missing, leave the link unresolved even if a single subfolder contains a note with this name. Short labels in Chat mentions do not change Markdown resolution.

Use the same path rules for navigation, Codex actions, deletion previews and link repairs. Resolve incoming links before a move or rename, while their targets still exist at the old paths. Include repairs to confirmed references in the same undoable operation. Leave unresolved references untouched.

On a file or folder move, update relative attachment links, view sources and folder filters in original settings and saved files, pinned destinations and structured chat citations. Refresh live tab and navigation references from the same change. Preserve original quoted text. Follow recorded moves by change ID and verify the target revision or source fragment before a pending write or undo. If a replacement occupies the old path and identity is uncertain, report a conflict. An ambiguous citation can offer the historical revision.

The [Knowledge Graph](../product/views.md#knowledge-graph) view combines `sources` with pages of [link occurrences](../../sdk/README.md#note-links) from the index. The parser resolves each Markdown reference at its use site. Group passages by exact path and keep unresolved targets separate. An index update restarts the read. Replace map and lists together and report incomplete coverage. A passage publishes `open` with the indexed source revision and UTF-16 range. Check the disk revision, current buffer and bounds before navigating.

### Tasks in Markdown

The editor, Codex and custom views use the same [task date format](../product/tasks.md#due-dates-and-completion). A task lives in a Markdown list item. Space writes one line per task.

```markdown
### Kitchen
- [ ] Choose a faucet 📅 2026-12-25
- [x] Measure the dishwasher opening
```

- Read `[ ]` as open and `[x]` or `[X]` as completed. Exclude examples in code blocks. The closest preceding section heading supplies the group when present. A task can have no heading.
- Recognize a due date only when the final suffix is `📅 YYYY-MM-DD` with a valid calendar date. Ignore trailing whitespace when reading it. An invalid date or a date inside the task description stays literal text. A task without a valid suffix belongs in `No due date`.
- Toggling completion edits only the checkbox. Setting, changing or clearing the due date edits only the suffix and its separator. Preserve the remaining Markdown, including links and indentation. Postponing an open task adds one calendar day to its existing date. The action is unavailable on completed or undated tasks.
- Identify the task by the source file, revision and checkbox position. Validate the source before applying a change. If an intervening edit makes the target uncertain, refresh the row and report a conflict. Two identical task descriptions can refer to different checkboxes.

The [Tasks view](../product/tasks.md#built-in-tasks-view) filters by folder subtree, date and completion state. `Any date` includes undated tasks. Group by note, due date or heading. Saving `Today` or `Tomorrow` stores the relative filter. Recompute the matching date on open, at local midnight and after reconnecting. This refresh leaves the files and history untouched.

**Calendar.** Space follows the browser's local calendar. Provide its time zone to the service for task queries and Codex assignments, including work that continues after the tab closes. Store each due date as a calendar date with no time or offset. A different VM time zone must leave the day on the task unchanged.

**Verification.** With a Moscow browser at 00:15 on 31 December 2026 and a VM still on 30 December in UTC, postpone a task due on 31 December. Verify the line ends in `📅 2027-01-01`, the task leaves `Today` and it appears in `Tomorrow`. Undo and redo from the notification. Reopen the saved `Today` view on 1 January and verify the task appears once.

## Search at the expected scale

Plan for thousands of notes over several years. The Space service in the VM owns one [in-memory SQLite database](https://www.sqlite.org/inmemorydb.html) for the active workspace. The browser, custom views and Codex query it through the Space API. Opening or closing a browser tab has no effect on the index. Restarting the service rebuilds it from Markdown and CSV files. The cost is a fresh scan on startup and memory proportional to the indexed text and records.

### Building and updating the index

1. A dedicated worker in the Space server process owns one long-lived `:memory:` connection. Start observing filesystem changes before enumerating files. Serve the window and allow direct file access while the worker processes small batches. Interleave interactive queries with these batches.
2. Record note paths, revisions, titles, text fragments, headings, note link occurrences and task positions with their status and due date. Store chat messages by conversation and message ID. Index decoded CSV data records by source position within the saved revision. Follow the [folder rules](#folder-visibility-and-search). Keep PDF contents, raw exports, Git history and view source code outside the text index.
3. After a successful Space edit, replace the affected file's records together in a SQLite transaction. Update both sides of a rename and all repaired links together. Refresh the open note, matching task occurrences and active queries. A late scan result for an older revision must never replace a newer edit.
4. Reconcile changes observed during the scan before declaring it complete. On external edits, replacements, moves and deletions, refresh or remove affected records. Rescan after missed filesystem events or a bulk checkout. The index is disposable. If an update fails after a Git commit, keep the committed edit and repair the index from the files.

### Search results and coverage

The [overlay](../product/search.md) searches as the user types. In `All`, return note titles and passages, then chat messages and CSV records. Each type also has its own filter. Ignore results for superseded queries. Results carry a short excerpt and a source reference so the browser can open the matching passage, message or cell and Codex can request more context. Check both the saved CSV revision and the open draft before revealing a cell.

**Search method.** Space uses indexed columns for structured queries such as task status and due date. For substring matching use [SQLite `instr`](https://www.sqlite.org/lang_corefunc.html#instr) over normalized text in memory. Match case-insensitively and treat Cyrillic yo (U+0451) and ye (U+0435) alike. This scans the candidate text, so measure it with actual note, CSV and chat volumes before introducing a full-text index.

| Coverage of the requested scope | Browser and API behavior |
| --- | --- |
| Building or catching up | Show available matches and `Indexing… Results may be incomplete.` in search and affected task lists. Refresh without requiring a new query. Mark the response as partial for Codex. |
| Complete | Allow a definitive empty result for that query. Keep pagination separate from index readiness. |
| Files could not be read | Identify skipped paths and allow retry. Keep unaffected results available and report incomplete coverage. |

Codex may read a known file while indexing continues. An exhaustive request such as “list all open tasks” needs complete coverage of the requested scope and all result pages. On failure, identify what remains unchecked. Before a move or deletion that depends on incoming links, finish the relevant scan or verify the references directly against the files.

### How Codex finds relevant material

The local overlay matches text and runs structured queries without a model. Only an explicit request through Chat or `Ask Codex` starts a search by meaning. Codex interprets the request and chooses the queries. Space uses no separate embedding model or vector index.

1. Start with the [context at send time](../product/codex.md#context-at-send-time), including explicit mentions, any quoted text, the active view and its filters. Use stable references to fetch selected passages. Keep the rest of the workspace out of the initial request.
2. Search titles, note text, tasks and [chat history](../product/codex.md#chat-history) as needed. Return bounded pages of excerpts with source references, coverage and a continuation cursor. Group duplicate hits from the same passage. For a known attachment or export outside the index, read the relevant file directly.
3. Codex can try related terms and word forms, follow links and read surrounding paragraphs or adjacent messages. For example, a question about “bathroom renovation” may lead to queries for “restroom” and “tiles”. Verify the original passages before drawing conclusions. A discussion of an option is insufficient evidence that the user chose it.
4. Use the [source links](../product/knowledge.md#check-the-sources). Let the user open the matching note fragment or message. If the search is incomplete or inconclusive, state the gap. A complete text index still cannot guarantee discovery of every paraphrase.

For a request to process **every file** in a folder, page through `files` in inventory mode and track completed files against their observed revisions. Work in batches that fit the current context. Report skipped files and recheck changed ones on retry. Keyword matches alone cannot establish that the whole folder was processed.

### How local note applications handle indexing

| Application | What the documentation or source establishes | Relevance to Space |
| --- | --- | --- |
| Obsidian | Markdown files remain editable elsewhere. Obsidian refreshes after external changes, saves a [rebuildable metadata cache in IndexedDB](https://obsidian.md/help/data-storage) and exposes [headings, links and list items](https://github.com/obsidianmd/obsidian-api/blob/master/obsidian.d.ts#L2308-L2421). Its [Search guide](https://obsidian.md/help/plugins/search) documents text and task queries. | The metadata cache can support structured lookups. The documentation reviewed here leaves the storage of the core full-text search index unspecified. |
| QOwnNotes 26.4.6 | The desktop app creates a [SQLite database in memory](https://github.com/pbek/QOwnNotes/blob/v26.4.6/src/services/databaseservice.cpp#L96-L106). Its [note search methods](https://github.com/pbek/QOwnNotes/blob/v26.4.6/src/entities/note.cpp#L1345-L1400) query names and text there. | [SQLite's in-memory mode](https://www.sqlite.org/inmemorydb.html) separates the choice of query engine from the decision to save its data between runs. |
| Zettlr 4.11.1 | It [persists file descriptions](https://github.com/Zettlr/Zettlr/blob/v4.11.1/source/app/service-providers/fsal/fsal-cache.ts#L130-L169). Its [search queue](https://github.com/Zettlr/Zettlr/blob/v4.11.1/source/app/service-providers/search/index.ts#L92-L163) loads each candidate's [contents](https://github.com/Zettlr/Zettlr/blob/v4.11.1/source/app/service-providers/fsal/fsal-file.ts#L136-L142) and reports results progressively. | Caching metadata alone still leaves file reads on the search path. Repeating that work for every keystroke is a concern for the Space overlay. |
| SilverBullet | The [object index](https://docs.silverbullet.md/Reference/Internals/Indexing%20Internals) lives in the browser and refreshes changed pages. One [Tantivy text index per workspace](https://docs.silverbullet.md/Reference/Internals/ADR/013%20Server-Side%20Search) runs on the server. It [survives restarts and flags incomplete results](https://docs.silverbullet.md/Features/Search) during background updates. | A server can share search across clients and tell them when its results are incomplete. |

### Checks for the Space implementation

- Restart the service and search for a phrase in a note near the end of the scan. Verify the partial indicator, the automatic appearance of the hit and the equivalent coverage status in Codex. A browser reload during the scan must reuse the service's progress.
- Ask about a decision mentioned in an old conversation using different words. Include both a rejected option and a later decision. Check that Codex cites the deciding message. Remove the decision from the test copy and verify that the answer describes the remaining uncertainty.
- In the [prototype](../product/mockup.html#overlay), check that `KY` finds `Kyoto` and `fauc` finds `faucet`. Separately test Russian text with U+0451 in a note and U+0435 in the query, then reverse the two. Normalize both query and searchable text, retaining the original for display and source highlighting. SQLite's [default LIKE](https://www.sqlite.org/lang_expr.html#like) only folds ASCII case. [FTS5 trigram](https://sqlite.org/fts5.html#the_trigram_tokenizer) full-text queries need a separate path for terms shorter than three characters.
- Check a Space edit, an external editor replacing a file, a rename, deletion, undo and a Git pull. Refresh affected note text, links and tasks together. A move across the `.space/` boundary must update search membership. A stale search hit must never authorize editing the wrong line.
- Compare results before and after rebuilding from Markdown and CSV. Verify that hits open the correct chat message, task line or CSV cell. Measure startup time, memory use and search latency during bulk changes with representative notes, tables and conversations. See [measurements on the reference VM](../../backlog/vwht-release.md#log).

## One Git repository

Space uses the workspace's own Git history. Automatic commits appear alongside the user's commits and can travel with a normal [push](https://git-scm.com/docs/git-push) of that branch. This removes the need to transport a second version store. Disk usage is a low priority.

**Source files.** Old notes, retained documents and generated notes follow the same Git history rules. Excluding a folder from note search has no effect on Git. Previously committed files remain in earlier snapshots after [deletion](https://git-scm.com/docs/git-rm) and travel with that history when the user pushes it. Space never [rewrites history](https://git-scm.com/book/en/v2/Git-Tools-Rewriting-History) to purge them.

### Chat history and credentials

Persist sent messages and agent replies in the original conversation. Commit a transcript update when a turn completes, stops or pauses for input. Save partial output locally during streaming and recover interrupted turns on restart. A transcript-only commit appears in Git and stays out of Space's `Change history`. An edit to a note from that conversation remains independently undoable.

Anyone with read access to a synchronized repository can read the committed messages, including quoted text and any secrets pasted into them. Space must keep its own authentication material and the credentials used by Codex and Git outside the workspace. Do not copy tokens, private keys or authentication responses into chat records, settings, diagnostics or commits. Store only the conversation content and the references needed to render it.

### Version boundaries

- Resolve the selected directory itself. Never attach Space to a repository in an ancestor directory. Preserve the existing branch and history. A new repository gets an initial baseline of eligible files. For an existing repository, record uncommitted starting versions of affected files separately before a Space mutation. Treat pre-existing content as outside the agent's assignment.
- Respect the user's existing Git exclusions. If a required path such as `.space/assignments/` is excluded, name the conflicting rule and withhold operations that depend on it. Reading and searching remain available. Exclude `.space/pending/`, `.space/tabs.json` and `Incoming/` before the initial baseline.
- Each independently undoable Space action creates one commit. A move, synchronized heading and all link repairs that belong to it share a commit. Serialize edits received by the service and check the base revision again when each writer reaches the front of the queue.
- Start a five-minute interval on the first accepted body write to each note or CSV file. Further writes keep that deadline. Record the latest accepted text once per changed interval and on finish. Skip unchanged intervals and stop after a clean one. Each version has one `You` entry in workspace history and, for Markdown, in note history.
- Finish the affected drafts before a different writer takes over or an action touches them, including link repairs, task edits, CSV record changes, undo and restore. Creation, synchronized heading renames and Codex edits commit immediately. Leave unrelated pending edits alone.
- Give each action commit a short subject and a `Space-Change` [Git trailer](https://git-scm.com/docs/pretty-formats). The single-line JSON object contains `version` (1), `change` and an optional `completion`. Record the stable change ID, operation ID and argument digest, origin, affected paths, assignment and details needed for reversal. Read file contents from the commit and its first parent. Empty folder operations and a reversal marked `Kept` can leave the Git tree unchanged.
- The [inbox example](../product/mockup.html#changes) yields five content-change commits for three separate moves and two independent edits. The assignment ID groups them into one card and one expandable entry in `Change history`. An unrelated user edit between the moves remains a separate entry.
- Derive the visible timeline from content changes and their records. Exclude bookkeeping files from the displayed file count. Automatic chat persistence and tab navigation never create visible change entries. Preserve observed changes from other editors, including committed changes pulled by the user, without committing the same version twice.

### Saving a whole file

A [whole-file save](#one-file-contract) takes its bytes from a file reference, `{text}` or `{base64}`. A direct copy leaves the source in place. For a [script result](tools.md#saving-a-script-result) from `/scratch/`, the main agent supplies `inputs` with the distinct source references captured before processing, or `[]` for independent output. Space can verify only the dependencies the agent declares. All other sources omit `inputs`.

1. [Workspace](../../server/workspace.ts) looks up the operation before opening the source. Its fingerprint binds the action, destination, expected revision, source and dependencies to the assignment or view invocation when applicable. For scratch, match by content digest and sort the inputs by path. An exact retry returns the saved change and current undo state even after scratch disappears. Record a pending local save for associated [Incoming revisions](#temporary-inputs).
2. The [file writer](../../server/file-write.ts) pins a direct source by file descriptor. For scratch, stream a private copy outside both mounts while checking length, digest and source identity. Discard it on success, failure or cancellation. Validate Markdown incrementally as UTF-8 without NUL so binary data cannot break [link checks](../../server/files.ts).
3. Recheck authority, dependencies, the destination and open drafts after asynchronous work. A report can be an input to its own replacement. In that case the input and destination revisions must agree. Check the original immediately before installation.
4. [Store](../../server/store.ts) compares the verified bytes with the blob produced by [git hash-object](https://git-scm.com/docs/git-hash-object) using `--no-filters`. Create regular non-executable files, preserve mode on replacement and record newly created paths for [recovery](#saving-and-recovery). Verify the installed result and recheck other inputs before advancing the branch. A conflict blocks publication or triggers journal recovery.
5. Return `{change, rev}` and refresh the index, browser snapshots, watches and change cards from the committed paths. Batch items share the assignment's history group. Each successful item remains visible and undoable if a later item fails.

### Saving and recovery

Space serializes writes within a workspace. For an editor write, verify the revision, staging and branch, and capture any earlier external edit. Persist a [pending edit](data-model.md) in `.space/pending/draft.json`, atomically replace the edited file and promote the record to its path-specific journal. Flush files and directory entries before acknowledging the new disk revision. Keep the prior receipt until replacement succeeds.

On the service poll, at finish or on clean shutdown, publish the pending bytes against their original Git version. Mark this journal `historyOnly` so publication and recovery leave the live file alone. If another program has replaced or deleted it, record that change separately after the accepted text.

The service uses the Git CLI and a local journal to [recover interrupted changes](../operations/README.md#monitoring-and-recovery).

1. Check the current branch, tip, index and paths against the expected revisions. Stop on unresolved conflicts, staged edits to a target, an ignored file that would need tracking or an unexpected branch change. Preserve unrelated staged work. Report the affected paths. Never reset, stash, force-add ignored inputs or rewrite user history automatically.
2. Use a temporary [Git index](https://git-scm.com/docs/git) based on the observed tip to prepare a candidate commit from the intended bytes and change record. Write a local JSON journal at `.space/pending/write.json` with the operation ID, change ID, branch, old and candidate commit IDs, and the state of each path before and after the operation. Represent absent paths and empty directories explicitly. Persist it before touching live files. Include directory operations in the permanent change record so undo can recreate an empty folder.
3. Recheck the affected paths, use temporary files and atomic replacements per path, then verify the resulting contents. Advance the branch with [git update-ref](https://git-scm.com/docs/git-update-ref) conditional on its previous tip. Reconcile only the affected entries in the normal index if they still match their expected state. Preserve any intervening staging. Publish success after the commit is reachable and the change card can be reconstructed.
4. Recover pending writes before indexing, classifying external edits or serving new mutations. For a reachable candidate, reconcile the index and rebuild the result without applying the operation twice. For an unpublished candidate with an unchanged branch, restore the previous version only for paths still matching Space's intended writes. Preserve intervening changes. If either state is unclear, surface a conflict and keep the recovery record. Resume affected mutations after reconciliation.

After Git recovery, compare any staged note replacement with its base and expected revisions. Finish pending edits before observation and indexing. Check the original commit, change ID, operation and resulting blob to recognize an already published edit. Keep the recovery records and block unsafe writes when the evidence conflicts.

External tools can observe intermediate files during a multi-file change. The journal supports recovery across that interval. External programs do not share the Space write queue. Compare detected contents against the operation record before treating filesystem events as Space's own writes.

### Restoring note text

Open the timeline for a note from Files or with the history window command. Resolve the change ID, affected path and selected side on the service. Follow known moves, reject ambiguous identity or deletion and require a readable existing Markdown note. Compare with current disk text and bind confirmation to that revision. Block restoration for either actor while a connected window reports an unsaved or conflicting draft on the target. Write the selected bytes at the current path as one reversible change. Keep the filename and related files intact even when the heading differs. A stale preview needs a fresh comparison.

### Selective undo and redo

For whole-file changes, [History](../../server/history.ts) follows verified moves and streams the saved and previous blobs from the commit and its first parent. Check the working file and HEAD before applying an inverse. Preserve later or ambiguous edits as `Kept`. If either version exceeds 16 MiB, show sizes without loading either version.

Use [Git diff](https://git-scm.com/docs/git-diff) to inspect versions. Space applies an inverse operation to the current files and records the result in a new commit linked to the original change. For a task completion, revert only the checkbox and preserve a later date edit. If a text fragment is ambiguous, keep the current content and mark it `Kept`.

For a move, check that the destination is free and re-evaluate links against current files. Follow recorded moves of referring CSV files, stopping at deletion or replacement. Match intact records first, then unchanged fields in edited records. This preserves the spelling of earlier links and distinguishes originally missing targets from paths repaired by the move. Identical records have no persistent identity. Handle new links relative to the table's current folder.

Process group undo in reverse order. Each successful reversal commit records the group action ID and the original change ID. If interrupted after two steps, reconstruct `Redo 2` from those commits. Replay just those actions in their original order. A previous individual undo stays separate. Confirm deletions on manual redo, even for an original Codex change. Neither operation moves the branch back to an earlier commit.

For a direct CSV edit followed by later changes, only reverse records that are still unique and intact in their original positions under the same header. If the original operation changed the table structure or safe reversal is uncertain, keep the current file. When the expected revision is still current, undo can restore the complete original bytes.

## Tabs and navigation

The main area has one ordered list of tabs and one active tab whenever the list is nonempty. Blank tabs, notes, CSV files, file previews, `Tasks`, `Change history` and custom views use the same list. Closing the last tab shows the start page with zero tabs. The user can show or hide `Files` and `Chat` independently and resize the panels beside the document.

- After finishing any active edit, the tab plus adds and selects a blank tab. The start page offers `New note` at the root and a picker under `Open note`. Disable the picker if there are no notes. Canceling keeps the blank tab. It carries no document context for Codex.
- A normal click on a file, link or task opens the destination in the active tab, creating the first tab if needed. The first destination replaces a blank tab’s placeholder without adding a Back entry. `Open in new tab`, Ctrl-click on Linux and Windows, or Cmd-click on macOS opens a separate tab in Space.
- On successful foreground navigation or restoration, reveal the active note or preview by full path in `Files`. Expand its ancestors, clear any folder selection and scroll the tree as needed without taking focus or showing hidden panels or paths. Save, refresh and background opens preserve manual collapses. Expand and collapse all apply recursively within the current window.
- Switching tabs preserves the editor mode, cursor, scroll position and filters for each open tab. [Back and Forward](../product/workspace.md#tabs-and-navigation) navigate within the current tab. Following a task to its Markdown line and going back restores the filtered list at its previous position.
- `Save view` on the right of the navigation row creates a new file from the current settings. Closing a tab leaves the view and any files intact.
- When a request calls for an additional document, Codex opens it in a new tab. If the user is editing a note and asks Codex to gather related notes, preserve the editor's focus unless the user asks to switch. A background assignment leaves the active tab alone.

### Restoring tabs

On reload or restart, reopen the ordered list and activate the previously selected position. Two tabs can point to the same target. Store `file:<path>` for every workspace file, `blank` for each start page tab, `history` for change history and `view:<id>` for any catalog entry, including `view:tasks`. Load current data using the file settings or the original view defaults respectively. Per-tab navigation history, transient filters and cursor positions stay in the live session.

The browser restores Files and Chat even with no tabs. Use the [workspace identifier](data-model.md#browser-preferences) from the session to load preferences once. Save changes on a toggle, keyboard resize, reset or completed drag. Existing windows keep their current state until reload. If storage is unavailable or invalid, use the normal defaults and keep the controls usable.

Apply the [window breakpoints](../product/workspace.md#interface-guidelines). Remember the overlaid panel separately from the visibility of panels beside the document. Fit both panels around at least 320 px of document space, giving priority to the last resized side. Keep preferred widths for a wider window.

The browser reports changes to the list or selection as they happen. The service atomically replaces the previous snapshot, including when the last tab closes. Update paths when Space moves or renames a target. Recover the last acknowledged snapshot after an unexpected disconnect. Restoring tabs must never repeat an agent request or a file edit.

**Tab storage.** Space keeps `.space/tabs.json` local to this VM's workspace using a [repository-local Git exclusion](https://git-scm.com/docs/gitignore). Omit it from automatic commits and `Change history`. A full folder copy preserves it. A fresh clone shows the start page with zero tabs.

**Check.** Open a note, `Tasks` and a saved custom reading list in that order. Select `Tasks`, reload the browser and restart Space. Check the order and selection after each step. If a target is missing, skip it and retain the other tabs. If the active target is missing, select the next surviving tab or the previous one at the end of the list. With no valid tabs, show the start page with zero tabs. Verify that two blank tabs survive reload and that closing every tab and reloading leaves none.

## Workspace model and API

### Logical relationships

A task lives in the Markdown text. A task occurrence is one place where a view shows that line. A custom view can show the same task under both a date and a project. One custom implementation can serve several saved variants. Each variant can open in multiple tabs, each with its own view instance, current state and available actions. Every view can run directly from **Views** without a saved file.

```mermaid
erDiagram
    WORKSPACE ||--o{ NOTE : contains
    WORKSPACE ||--o{ ATTACHMENT : contains
    NOTE }o--o{ ATTACHMENT : references
    NOTE ||--o{ TASK : defines
    WORKSPACE ||--o{ SAVED_VIEW : contains
    WORKSPACE ||--o| TAB_LIST : remembers
    TAB_LIST ||--o{ TAB : orders
    TAB ||--|| VIEW_INSTANCE : displays
    WORKSPACE o|--o{ VIEW_CODE : stores
    INSTALLATION o|--|{ VIEW_CODE : ships
    VIEW_CODE o|--o{ SAVED_VIEW : renders
    SAVED_VIEW o|--o{ VIEW_INSTANCE : configures
    VIEW_INSTANCE ||--o{ VIEW_ACTION : exposes
    VIEW_INSTANCE ||--o{ TASK_OCCURRENCE : displays
    TASK ||--o{ TASK_OCCURRENCE : supplies
    WORKSPACE ||--o{ CONVERSATION : retains
    CONVERSATION ||--o{ MESSAGE : contains
    WORKSPACE ||--o{ ASSIGNMENT : scopes
    CONVERSATION o|--o{ ASSIGNMENT : includes
    WORKSPACE ||--o{ HISTORY_ENTRY : records
    ASSIGNMENT o|--o| HISTORY_ENTRY : groups
    HISTORY_ENTRY ||--|{ CHANGE : contains
    GIT_COMMIT }|--o{ CHANGE : records
    CONVERSATION ||--o{ CHANGE_CARD : displays
    HISTORY_ENTRY ||--o{ CHANGE_CARD : supplies
```

A Codex assignment originates in Chat or the overlay. Only chat messages enter conversation history. A read-only assignment has no change history entry. An assignment that makes edits has one grouped entry, even when it stops early. User edits and observed edits from other programs can have history entries without an assignment.

### One file contract

[Workspace](../../server/workspace.ts) applies the [action schemas](../../shared/api.ts) to requests from the editor, [view SDK](../../sdk/README.md#read-or-change-a-file) and [agent tools](tools.md#file-operations). A first read needs only a path. Space returns a reference `{path, rev}` that identifies the version the caller saw. The connection determines access. If someone edits a report while Codex rebuilds it, the path still matches but the revision check protects the newer report.

| Action | Request | Result |
| --- | --- | --- |
| `files` | Optional `folder`, `recursive`, `limit`, `cursor` and agent `inventory` flag | A page of metadata, skipped entries and a continuation when more remain |
| `stat` | `path` | `{ref, size, mtimeMs}` without transferring contents |
| `read` | `path` and optional `rev`, `as`, `offset`, `length` | Reference, size and UTF-8 text or Base64 bytes with a continuation offset |
| `create` | `path, from` and script inputs when applicable | Save at an unused ordinary path |
| `replace` | `path, rev, from` and script inputs when applicable | Replace the inspected version at the same path, even if a Markdown heading changes |
| `move` | `path, rev, to` | Move or rename and repair verified links as one change |
| `delete` | `path, rev` | Apply the caller's [confirmation and recovery rules](#space-api-and-visible-results) |

A [folder listing](../../server/file-list.ts) reads lightweight metadata. Restart if the inventory changes between pages. Agent inventory mode includes revisions, processing status and unreadable entries. A view's listing omits excluded names, counts and errors. By default, `read` returns up to 32 MiB of UTF-8 text and rejects larger files in text mode. Use `as: "bytes"` for larger files, passing the previous `rev` on continuation. Agent byte ranges default to 4 KiB. The SDK follows pages and decodes bytes. Browser previews and CSV table limits apply independently.

Resolve relative paths against the trusted workspace root. Apply [file and directory checks](../../server/input-file.ts) independently to each source, dependency, destination and both sides of a move. Reject traversal, filesystem links, URLs and arbitrary absolute paths. Recheck file identity after reads. External downloads use the [attachment service](tools.md#saving-a-web-attachment).

- [Ordinary files](../../shared/view-files.ts) use content revisions. Only ordinary paths can receive a [whole-file save](#saving-a-whole-file). Drafts, heading changes, patches, tasks and CSV row edits have their own format checks. Never rewrite a file from a preview prefix.
- [Incoming files](#temporary-inputs) use file identity. Codex can also use [authorized materials](#folder-visibility-and-search), including personal guidance, shared attachments and user material under `.space/Sources/`, as sources or dependencies. Saved views and view code have dedicated edits. Git internals and recovery records stay private.
- Only the active attempt resolves `/scratch/`. [Private tools](../../server/mcp.ts) pass its root and cancellation signal through [Assignments](../../server/assignments.ts) outside the JSON arguments, including for batch items. Commands share scratch. Only the main agent can request a save. Stop revokes access.

### Space API and visible results

```mermaid
flowchart LR
    User[User actions in Space] --> API[Internal Space API]
    Chat[Codex in Chat and overlay] <--> Tools[Private Space MCP tools]
    Tools <--> API
    Files -->|Direct read only| Chat
    API -->|Content and window commands| Views[Built-in and custom views in the browser]
    Views -->|State and command results| API
    API -->|Change saved data| Edit[Reversible change]
    Edit --> Files[Workspace files]
    Edit --> Git[Workspace Git commits]
    Git --> History[Change history grouped by assignment]
    History -->|Agent edit| Receipt[Card or notification]
    Receipt -->|Undo or redo| API
    History -->|Undo or redo| API
    Files -->|Changed files| Index[SQLite in memory]
    Index -->|Excerpts, tasks and coverage| API
```

The browser and Codex share a catalog of Space actions. See the [tool guide](tools.md) for the subset available to Codex, additional agent actions and examples. Menu items, keyboard shortcuts, overlay commands and Codex tool calls share the same checks on target paths, revisions and recoverability. A card, a notification and a history row refer to the same committed changes. Undoing a change through any of them updates the others.

**Mutation contract.** Each request carries an operation ID, action, targets, expected revisions and arguments. The service derives the origin from the connection and attaches the authenticated window or current assignment attempt. For the browser-only `writeDraft`, keep the receipt locally until publication. Each window numbers its writes in order. Accept an exact receipt replay or a higher number from a live window. Reconnects receive fresh window IDs, which prevents a delayed write from reversing a later revert. Bind `finishDraft` to the last accepted operation on that path. Store the operation ID of each committed action with its result in the change record. Repeating an identical committed request returns the recorded outcome and current undo state. Reject reusing its ID with different arguments.

**Ordinary deletions.** Check incoming references for both origins. Check Git exclusions even for tracked files, since undo would recreate each path. Reject moves and deletions that exceed the 256 MiB limit on reading a Git blob for undo. Check both versions of every repaired file against this limit. If a Markdown source cannot be checked, report its workspace path. Whole-file saves support streaming above that size. A live assignment receives the committed change immediately, including for a patch, a published view action or a reversal. For a manual deletion, return a preview to the requesting window. Bind the confirmation to that window and recheck the operation, targets, revisions and incoming links before applying it. Codex has no access to the browser’s `confirm` action.

| What Codex can do | API behavior |
| --- | --- |
| Discover actions | The agent’s `actions` request lists descriptions and operation ID requirements. Pass `names` for selected argument schemas. Use `inspect` to discover controls published by the active custom view. |
| Inspect the window | Report the ordered tabs, active tab, visible panels and each view's source, selection and current filters. Include stable target IDs and a revision for the state being inspected. Distinguish the context captured at send time from the live window. |
| Control the interface | Route commands such as opening a note in a new tab, activating a tab, going back or changing a filter to the window that received the request. Return the resulting state after the browser confirms the action. If the target has changed, return the current state so Codex can reassess the request. Never silently substitute the newly focused tab. |
| Work with saved data | Use the same actions for notes, tasks, files, views, settings, conversations, history, undo and redo. Return the affected objects and any change IDs. |

A hidden chat assignment leaves tabs and panels alone. The user can still issue window commands through the overlay. If the window closes, report window actions as unavailable and keep independent workspace operations running. On reconnection, refresh the data and inspect the actual window before reporting success for any unacknowledged command. Never replay a delayed tab switch automatically.

**Coverage check.** Verify that Codex can discover and invoke each published view action. Check that an ordinary agent deletion produces one undoable change and that a manual deletion waits for confirmation.

**Example.** Start editing a trip plan. Open the book list in a new tab using the file menu, then repeat from the same starting point with a modifier click and a request to Codex. Verify two tabs in each run. Switch back to the plan and check the editor mode and cursor. No run creates an entry in `Change history`. Verify that menus, the overlay and the API expose only the supported tab actions.

### Agent file access

Codex reads workspace materials through [private tools](tools.md). Only `space` can apply changes to the live workspace. Space validates requests, repairs links on moves and records each reversible operation.

| Kind of work | How Space handles it |
| --- | --- |
| Search and analysis | Scripts and terminal commands can search read-only files and process exports offline. Each attempt has a writable temporary directory outside the workspace. Public lookups use Codex web search. |
| Web attachments | The service handles [direct downloads](c4/README.md#how-a-film-poster-reaches-a-note) through the main agent's private action. The service chooses the folder and ignores filenames sent by the host. |
| Text edits to Markdown, CSV or custom view source files | Accept a targeted patch in the familiar Codex patch format through an MCP tool. Validate the target and expected content before applying it. If the context has changed, return the conflict and current fragment so the agent can revise its edit. |
| Tasks and file operations | Offer dedicated actions for changing a checkbox or date, moving a note with its links and similar operations. Record a deleted folder and its contents as a single change. |
| Bulk work | `files` with `inventory: true` pages through inputs and progress. `read` with `as: "bytes"` continues at a byte offset with the same revision. `prepare_image` accepts a selected original or a scratch output. A script can prepare files and a list of requested changes in the temporary directory. One API call can submit the batch. Space validates each operation and reports what actually succeeded. A single submission can produce several individually reversible changes in one card. |

Protect the live folder from direct writes by Codex and its child processes. A tool description alone cannot enforce this boundary. Users can still edit the originals in another editor or synchronize them with Git. Space records detected external edits independently.

**Linux isolation.** Space uses [bubblewrap](https://manpages.debian.org/trixie/bubblewrap/bwrap.1.en.html) to separate Codex from Bash. The CLI has network access, a read-only login file, selected image copies and an optional Code Mode host. Its sandbox has no workspace mount or shell. Scripts and terminal commands see read-only materials and the SDK, with writable scratch space. They have no network, credentials, browser session, Git internals, recovery files or service socket. When isolation fails, Space explains the issue and keeps manual features available.

Allow patches to user materials, workspace instructions, skills and custom view code. Use dedicated operations for settings, conversation state and change records. Never accept a raw patch to service bookkeeping. Resolve file paths again when applying a patch, including paths in attached scripts' output.

## Interactive custom views

Custom views use HTML, CSS and JavaScript for the contents of a tab. A view can implement its own layout, drawing, gestures and interaction logic. A timeline with draggable items, for example, needs no timeline component in Space. The [window controls](../product/workspace.md#tabs-and-navigation), tab management, confirmations and change notifications remain part of Space.

### View files

Search Space lists one entry per implementation in **Views**. Space reads `view.md` from installed directories under `sdk/examples/` and custom directories under `.space/views/`. The directory name supplies the ID. The heading, API version, icon and JSON settings supply the defaults. Listing runs no view code and writes no files. The installed IDs `tasks` and `graph` are reserved.

Both origins use the [same SDK](../../sdk/README.md). `resolveView` supplies the original settings. Opening a file uses that variant's settings and its filename without `.view.md`. The two entries below share the installed graph, even after an update.

```text
Travel/
    Trip map.view.md
    Kyoto links.view.md
```

For example, `Kyoto links.view.md` can open a local map with its links panel.

```markdown
- View: graph
- Settings: {"source":"Places/Kyoto.md","scope":"local","panel":true}
```

A move repairs structured paths in saved settings and workspace definitions. Renaming a variant leaves its settings and implementation alone. Keep variant files and implementation code out of the note and task indexes.

### Shared code and independent settings

| Action | Result |
| --- | --- |
| Save another variant | `Save view` writes a new Markdown file with the same implementation ID and the current settings. The existing variant keeps its settings. |
| Change a filter or sort order | Update the current tab. Other tabs and saved files keep their own values. |
| Update the shared custom implementation | Apply the change to every variant using that ID. Record the code update once and identify the affected variants in the change details. Undo or redo updates all of them together and preserves subsequent settings edits. |
| Delete a variant | Remove its settings file after confirmation for a manual action or immediately for Codex. Keep the source notes and shared code. Undoing the creation of the first variant must also preserve any code now used by a later variant. |

### View runtime and Space API

```mermaid
flowchart LR
    subgraph Tab[View in an isolated frame]
        Code[View code]
        UI[Optional Space UI components]
        Bridge[View API]
        Code -->|Optional| UI
        Code <--> Bridge
        UI <--> Bridge
    end
    User[User] -->|Explicit input| Bridge
    Bridge <-->|Queries, named actions and results| Host[Space browser UI]
    Host <-->|Reads and validated actions| API[Space API in the VM]
    Codex[Integrated Codex] <-->|Discover and invoke specific actions| API
    Settings[Original view defaults or saved file settings] -->|View ID and options| API
    Source[Installed SDK or workspace implementation] -->|Implementation for that ID| API
    API <-->|Read and apply changes| Data[Workspace and Git history]
```

Space supplies one isolated runtime for both built-in and custom views. Using the visual components is optional. Every view, including one drawn entirely on a canvas, participates in the same [action catalog](#space-api-and-visible-results).

**Running view code.** Opening a view runs the current implementation without a trust prompt. This includes code created by Codex, edited outside Space or received through Git. Space keeps no trust records for workspaces, authors or code versions. Every view uses the same frame isolation, API checks and [deletion rules](#space-api-and-visible-results).

**When a view can write.** Opening, restoring, rendering and refreshing a view allow reads, calculations and changes to its temporary display state. Timers and subscriptions have the same limits. For example, a custom reading list can recompute reading statistics whenever a note changes. Only choosing `Mark as read` or asking Codex to do so changes the book's Markdown. The edit is immediately undoable.

1. On opening a view, give the instance its settings, current theme and a channel to the host. Let it query current workspace data, request local images by path and subscribe to changes. Close subscriptions and unregister actions when the instance closes.
2. The view publishes its selection, filters and named actions with their parameters. A custom timeline can expose `Reschedule task` with a task reference and a new date. Dragging a task and asking Codex to move it invoke the same operation. Codex can inspect the resulting state without interpreting pixels.
3. Space validates requests and performs edits through the ordinary workspace operations. Keep the originating user action or Codex assignment attached to the request. Return the committed result or an error to the view. Refresh every affected instance, including after undo, redo or a detected file edit.
4. If implementation files are missing, fail to load or require an unsupported API version, identify the affected view and files in that tab. Keep the settings and source notes readable. Offer to inspect the settings, open the source notes or restore the implementation from Git when available. Opening ordinary notes, indexing files and previewing historical revisions never execute view code.

**Action dispatch.** The Space runtime handles input for standard controls and fully custom views alike. Keep the channel for submitting changes private to the runtime. Check the original [browser input event](https://developer.mozilla.org/en-US/docs/Web/API/Event/isTrusted) when dispatching a click, keyboard command or completed drag. Capture the selected action and its arguments during that interaction. The host can finish the operation asynchronously through the [ordinary mutation contract](#space-api-and-visible-results). For Codex, bind the invocation to the specific action and current assignment attempt. Opening a view on behalf of Codex gives it read access only.

Reject writes that lack a matching invocation, including attempts to start a new assignment to perform the write. Ignore claims of user input or assignment identity supplied by view code. A completed invocation cannot authorize a second operation. Return the error to the view and leave files and history untouched. These checks constrain when code can act. They cannot establish that an unfamiliar view describes its action honestly.

**View isolation.** Space runs each instance in a [sandboxed iframe](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe#sandbox) with scripts enabled and a separate opaque origin. Use a dedicated [message channel](https://developer.mozilla.org/en-US/docs/Web/API/Channel_Messaging_API/Using_channel_messaging) for that instance. The host checks the caller, action and arguments and owns the service connection. Keep credentials, raw filesystem access and confirmation controls outside the frame. Verify isolation, resource loading rules and rejected calls from stale instances in the target browsers. The [VS Code webview design](https://code.visualstudio.com/api/extension-guides/webview) provides a reference for messaging and theme variables. Serve the frame with a restrictive [content security policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy). Supply local assets and approved attachments through the host. Block direct network requests and access to the browser's application session. Close the channel and invalidate pending calls when the instance is replaced.

### View updates

For a [folder collection](c4/README.md#how-a-gallery-follows-a-folder), the [service](../../server/file-list.ts) lists metadata in an ordinary folder at the requested depth. Check directory components without following links and exclude saved views, root `Incoming/`, root `.space/` and Git internals. Read names, types, sizes and modification times without loading contents. Reject an unavailable source and return skipped descendants alongside successful entries. File types are hints based on names. Image reads by exact path still verify the content.

The [SDK](../../sdk/README.md#read-or-change-a-file) can read text and bytes of any ordinary file on open, including a restored tab. A view can publish a single `create`, `replace`, `move` or `delete` for an ordinary file. The [host](../../client/bridge.ts) checks both endpoints and the source reference. The service repeats these checks for [agent invocations](../../server/http.ts). A view cannot move or delete a directory, even if one has replaced the file. Files and Codex can also act on folders. Only the host can confirm a manual deletion. Views have no private staging area. Reject state above 1 MiB and direct the caller to publish a file reference for large contents.

The [bridge](../../shared/bridge.ts) accepts a published attachment `open` with its exact path, including a known shared attachment. For this navigation action, only ordinary Markdown notes and CSV files accept revision checks, and only notes accept a selection. The host opens the current file using its own preview request. A view cannot retrieve preview content through that operation.

The [host](../../client/view-updates.ts) compares window snapshots for the active frame. It tracks validated file queries before dispatch, including missing targets. It reports changed paths previously queried by that frame. After a `sources` request it also reports additions and removals among ordinary notes and folders. Index notifications invalidate index queries. A reconnect refreshes the data even if the latest snapshot looks unchanged.

For `files`, the browser compares membership, content revisions, size, modification time and availability. Notify the frame only of affected folder queries, distinguishing direct children from recursive listings. A change to modification time alone refreshes the listing while preserving cached covers. File details come from the filesystem and stay out of saved view settings.

A [watch](../../sdk/watch.ts) caches query results within one subscription. Each load records the files, folder queries and index reads it uses. Subsequent loads reuse unchanged reads, discard superseded results and release unused entries. Invalidate affected reads after changes, Undo and Redo. Never join byte ranges from different revisions. Connected covers share image requests by path. Keep active forms separate from replaced lists. When the edited file changes, revoke the pending save and retain the entered values for review. Closing the frame releases the subscriptions.

The SDK tells the host when a CSV form opens and when the last one closes. This flag grants no actions. A source move revokes the old instance immediately. If a form is still open, the host keeps the disconnected frame visible for copying until the user reloads the repaired view. A save acknowledgment can close a form only if its current proposal still matches the submitted values.

### Optional Space UI SDK

Space includes the [SDK, working examples and review checks](../../sdk/README.md). A saved view must work offline with the VM running, including when Codex is disconnected. The installed Space release provides a versioned API reference and the matching component library locally. Codex can read the reference at `/sdk/README.md` through an offline command.

| What Space provides | How a view can use it |
| --- | --- |
| Theme and icons | Use the same CSS variables for text, backgrounds, dividers, focus, typography and spacing as built-in views. A custom drawing can read the theme without importing any components. |
| Basic controls | Use tabs, segmented buttons, search fields and filter bars alongside buttons, checkboxes, menus, headings, lists, cards and empty states. |
| Workspace controls | Compose task rows, note links and local covers. Bind a form's Save button to one published CSV edit. Built-in and custom views share the controls and underlying actions. |
| Authoring reference | Start with the installed API reference and a working example. Prefer shared controls where they fit. Show how to mix custom rendering with the theme, expose actions, report selection and handle updates. |
| [Review checks](../../sdk/README.md#check-a-view) | Check keyboard navigation, empty data, narrow windows, action discovery and undo. Use the same checks for a view built entirely from custom controls. |

Use the installed Tasks and Knowledge Graph sources as examples. Saving a variant leaves these files in the installation. To build a different view, read the source and create a workspace implementation under a new ID.

### Saving and checking a view

Codex uses `saveCustom` to write a new workspace implementation, its defaults and the first variant in one reversible change. Users find and open existing views in **Views**. [Save view](../product/views.md#saving-a-view) uses `saveView` to create only a settings file. It opens the file in the same tab, so **Back** restores the previous view and its temporary state.

Deleting a file leaves the open tab usable and its view available in **Views**. Restore that tab by implementation ID on reload. Undoing the creation of a view is a separate operation. Keep its shared files if any other variant depends on them.

- **Views.** Save two differently filtered files, delete both, reload and reopen the one original entry. Save a third file. Use history to restore one of the first two and check its own settings.

- **Tasks.** Save a relative date filter and check it across local midnight. Build a custom list with shared task rows and grouping. Completing a task shown under both today and its project changes one Markdown checkbox, removes both occurrences and offers one undo. Reopen offline after adding another task and verify that it appears.
- **Knowledge Graph.** Select and clear a node without changing panel visibility or map width. Open the second of two mentions, then return to the same selection and position. Verify a move and undo update the map and both link lists.
- **Custom reading list.** Use a custom cover layout with a standard filter and source links. Ask Codex to choose three books from the unread selection. Verify it sees the live filter. Change the layout to a completely custom rendering and verify the same actions still work without the UI library.
- **Shared update.** Open `All Books` and `Want to Read` in separate tabs. Ask Codex to add sorting by author. Switch between tabs and verify both offer the new option and retain their distinct filters. Select it in one tab and verify the other still sorts by title. Undo the code change once and verify both variants still open with their original filters. Fall back to the saved title order when the temporary author sort becomes unavailable.
- **Portability.** Open the book list and saved filters in a plain text editor. Copy the workspace including `.space` and `.git` to a new path and reopen the interactive shelf without Codex. In a separate copy, omit the custom view directory and verify the tab reports the missing code while the book list and filters remain readable.
- **External update.** With Space closed, pull a custom reading list implementation that tries to mark a book as read on load. Restore the tab, then reopen it from `Files`. Verify that the new code renders without an approval step and that Space rejects the write each time. Repeat on a refresh, a timer and a synthetic click. Check that the book and its history are unchanged. Opening the book list as ordinary Markdown still runs no view code.
- **Explicit edits.** Choose `Mark as read` and verify one reversible edit, even when the resulting refresh triggers another write request. Undo the edit. Ask Codex to open the shelf and verify the book remains unread. Then ask Codex to mark that book as read and verify one change in the original conversation.

## Codex integration

Space owns the UI, Markdown transcripts, source links, notifications, change cards and undo controls. The assignment service manages the Codex process and binds each request to its originating conversation or overlay and workspace.

### Connection and account

1. Install the Codex CLI separately in the VM. For personal local use, sign in with ChatGPT under the account that will run Codex. On a headless VM, enable device code login where available and run `codex login --device-auth`. Complete the flow in a browser on the host. Check the active mode with `codex login status`. [Codex authentication](https://learn.chatgpt.com/docs/auth)
2. Discover the executable on first use. Present [Connect Codex](../product/codex.md#connect-codex) in Chat and Settings or `Connect and ask` in the overlay. Explain access to workspace content and that the [model receives the prompt and relevant tool results](https://openai.com/index/unrolling-the-codex-agent-loop/). Typing a local search never sends it to Codex.
3. On connection, the service starts `codex app-server` as a child process. Exchange JSON-RPC messages over standard input and output. Only the Space port is forwarded. After `initialize` and `initialized`, call `account/read` to check authentication. This [installation](../operations/README.md#codex-in-the-vm) uses the CLI's file-based ChatGPT login outside the workspace. Return connection status and the visible model catalog to the browser. A fresh VM needs its own Codex sign-in to send new requests.
4. Use the user's [ChatGPT plan and available limits](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan). Never silently switch to API-key billing. Missing CLI, expired sign-in, exhausted limits and network errors should explain the remedy and leave notes, search, history and tasks available.

This decision covers a personal installation in a local VM. Before offering a hosted or commercial service, revisit authentication. The [App Server account documentation](https://learn.chatgpt.com/docs/app-server#auth-endpoints) restricts that use. OpenAI documents [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) separately.

### Read-only GitHub access

For each assignment attempt, the [launcher](../../server/codex-sandbox.ts) reads the [optional GitHub entry](../operations/README.md#github-through-codex) from the VM user's Codex configuration. Model discovery skips this step. The service parses the user file outside the workspace, checks the exact read-only URL and intersects configured tools with the [repository reads](tools.md#github-repository-reads). An unsupported or disabled entry contributes nothing. It never mounts the personal configuration.

The service sends the selected token to bubblewrap over a private pipe. Bubblewrap sets a fixed variable for the isolated CLI. The CLI uses it to authenticate directly to GitHub over HTTPS. Offline commands stay isolated. Before the first model call, Space checks the thread's private tool catalog and waits for optional GitHub discovery. Named status requests reuse the thread's connections. GitHub has a five-second startup timeout. A failed GitHub connection leaves the required Space tools available.

The [project timeline](c4/README.md#how-github-history-reaches-a-project-note) uses normal reads and a versioned note edit. The service stores no GitHub credentials or repository index. Resulting chat text and edits can contain private material and travel in Git. [Offline tests](../../test/github-native.test.ts) substitute both the model and GitHub. They cover successful reads, a rejected token and undo.

### Model selection

On explicit connection, read the pages of [`model/list`](https://learn.chatgpt.com/docs/app-server#models). Keep visible model identifiers, labels, effort levels and recommendations in memory. The list describes choices for this connection. The provider can still reject a request.

Resolve [model and reasoning](../product/codex.md#choose-a-model) once per attempt. Chat uses the conversation's explicit pair, then the workspace Chat default. One-off requests use only the workspace Search Space default. If a preference is absent, use the Codex default. If an explicit selection is unavailable, preserve the request for correction. Send the selected model through `thread/start` and the effort through `turn/start`. Keep both fields separate from prompt text and view settings.

The browser holds an unsent chat's choice in its draft. The first accepted send saves it with the first message. Later changes update the transcript header, including when a user resets the choice. A running attempt keeps its selection across questions. **Retry** resolves the latest choice for the original conversation or overlay while preserving the assignment ID and completed edits.

### Personal workflows

The owner can [ask for help in Chat](../product/skills.md#plan-a-workflow-in-chat) in their own words at any time. The request uses the usual Chat context and delivery path. Opening a workspace starts no assignment. The owner can discuss an example from their existing folder or start with an empty one and agree to specific changes.

The installed [core](../../guidance/instructions.md) directs Codex to save explicit preferences or recurring processes, ask before adopting inferred patterns and leave one-off exceptions in the request. Codex edits existing rules in place through ordinary versioned actions. This judgment belongs to the model. The service applies the same permissions, revision checks and history rules as for notes.

### Messages and tools

- On send, capture the active view, current filters, note references, explicit mentions and any attached quotation. Keep the original quote with the chat message. A pinned destination for decisions stays fixed as the user browses. Codex [retrieves additional context](#how-codex-finds-relevant-material) through the same workspace API.
- Use [App Server](https://learn.chatgpt.com/docs/app-server) to start a thread and issue `turn/start`. Record completion, failure or interruption from `turn/completed`. On Stop, revoke the run's ability to initiate further changes before calling `turn/interrupt`.
- For Chat, collect each `agentMessage` by item ID within the attempt. Apply deltas to that message and reconcile the completed text and phase once. Keep the same Space message ID from the local checkpoint through publication. Tool progress updates the status. Private reasoning and raw tool exchanges stay out of the transcript.
- If an input request publishes a draft before its completed item arrives, update only the matching, unchanged draft. A clarification question stays visible even when the agent echoed its text in an update.
- [Chat](../product/codex.md#follow-a-reply) folds consecutive `commentary` messages for a request. Start a separate group on retry. Keep `partial_answer`, `final_answer`, unclassified messages and clarification exchanges visible. Search and message links can reveal each saved update individually. In Search Space, reconcile completed text by item before combining the parts so corrected citations and image previews survive.
- Use temporary Codex threads. Space reconstructs context from its transcripts, assignment state and Git history after a process restart or workspace move. A one-time overlay request leaves no conversation in Space.
- Each attempt sends [the current core and request data](tools.md#request-context) separately. Retry rebuilds personal guidance and supplies the original request and current operation outcomes. Codex reads relevant procedures on demand.
- Use [native Codex capabilities](tools.md#codex-capabilities) for live search, JavaScript, images and delegated analysis. The main thread handles edits. [Private tools](../../server/mcp.ts) check the thread ID on each `space` call. Delegated and unidentified threads can use only explicitly listed read actions. Validate completed main-thread images, save them with `create` and embed the workspace path in the reply. Keep raw tool events and private paths out of the transcript.

**Tool transport.** A private [stdio MCP server](https://developers.openai.com/codex/mcp/) forwards [tool calls](tools.md) over a VM-local Unix socket bound to one active attempt. The service checks each call and returns its actual result. Each attempt has its own connection. Space revokes access at completion, failure or Stop. It exposes no public MCP endpoint and leaves global Codex settings untouched.

**Verification.** On the reference VM, Codex CLI 0.177.1 passed the [signed-in release check](../../backlog/vwht-release.md#outcome) for a private note read, streaming, interruption and reconnect. [Signed-in tool checks](../../backlog/2jqs-investigate-and-fix-web-access-for.md#outcome) covered public search, terminal input, Code Mode, image viewing and generation, and delegated reading. The [offline suite](../operations/README.md#release-checks) checks isolation and tool policies. Search results and generation availability can vary by date and account.

## Background assignments

The service owns each accepted assignment for its lifetime. Hiding Chat, switching tabs, closing the browser or losing the forwarded connection leaves the assignment running in the VM. The [background demo](../product/mockup.html#background) illustrates the hidden chat. The service extends that behavior across browser sessions.

### Assignment storage

Keep each unfinished assignment in `.space/assignments/<id>.json`. A running, waiting, stopped, failed or interrupted request retains its identity and progress. Chat requests also keep the context needed for retry. Checkpoint partial output in local `.space/pending/job-<id>.json`. One-off prompts and replies stay local to this copy. For an initial one-off send, record the checkpoint ID and content digest in the local write journal before creating the checkpoint. A rollback clears only the matching unpublished checkpoint. A published assignment keeps its prompt for retry.

On success, record the [completion](data-model.md) in the same commit that removes the unfinished file and saves any final chat message. Clear the local checkpoint once publication succeeds. After recovery, combine completed assignments from Git with unfinished files. Match repeated sends against the original request digest and derive the state of each edit from history. A completed request can have no edits and no conversation.

### Organizing the inbox

1. Space saves the user's request in the conversation and assigns the work a stable ID. A clarification and its answer belong to the same assignment. Once the service accepts the answer, the browser can close.
2. The agent requests each move or edit through the API. Space records the assignment ID, the change ID, the affected files and the information needed for undo. The original conversation can locate the changes by assignment ID even if the agent never sends a final message.
3. Space builds the report from completed operations. In the example, the report lists three moves and two note updates. The grouped history entry and the card share these five changes. The service saves the final reply in the conversation.
4. On reconnect, the browser fetches the current file tree, visible documents, assignment status and conversation history. It can render the card again without repeating the request or replaying the agent's tool calls. Refreshing during a run shows progress and the edits already made.

Each conversation keeps its cards in context. Persist the IDs of changes included in a card and read their current undo state from history. After an individual undo followed by `Undo all`, store the exact set successfully undone by that group action. In the example, `Redo 4` replays only those four changes, even after a reload.

### Delivery and interruption

| Situation | Behavior |
| --- | --- |
| Original conversation is visible | Update its card as changes become available. |
| Space is visible with Chat collapsed or another conversation open | Keep the card in the original conversation and show an in-window notification linking to it. Preserve the user's tabs and panels. |
| Browser is hidden, disconnected or closed | Continue permitted work. On return show the current file tree and make all cards available in their original conversations. No browser acknowledgment is required to apply a change. |
| Overlay request | Preserve the change in history and deliver its notification when the UI is available. The overlay leaves no chat conversation. |
| Agent needs an answer | Save the question and reject new actions for this attempt while it waits. Check queued batch items and delayed view calls again before dispatch. For a chat request, the Chat indicator leads to the waiting conversation on return. For an overlay request, indicate pending input on `Search Space` and reopen the question there with a cancel action. Keep it outside `Chats`. |
| User presses Stop or the agent fails | Stop accepting further changes for that run. Preserve completed changes and their cards. `Retry` resumes the interrupted step after checking which operations already succeeded. |

**Stop and retry.** Give each retry a fresh attempt ID under the original assignment. Check that ID for each queued action, including each item in a batch, delayed view calls and replies to questions. Stop cancels subsequent items. Finish or recover a write already in progress, then report its actual result. Look up completed operations by their original IDs. A lost reply or a user's later undo never causes an automatic reapplication.

Unattended work continues after the browser closes while the VM and service remain running. On a service restart, recover the effects of completed operations and flag interrupted work for review before retrying it.

## Evidence for the write path

Space needs to identify who changed each part of a file, associate related edits with one action and support selective undo after reopening a conversation. These checks guide the choice of write path and version storage.

| Comparable implementation | What it captures | Constraint for Space |
| --- | --- | --- |
| [Obsidian Copilot 4.2.0](https://github.com/logancyang/obsidian-copilot/blob/4.2.0/docs/agent-mode-and-tools.md#review-what-a-turn-changed) | Its [Codex adapter](https://github.com/logancyang/obsidian-copilot/blob/4.2.0/apps/obsidian/src/agentMode/backends/codex/CodexBackend.ts#L31-L33) requests the turn diff. The [fragment revert](https://github.com/logancyang/obsidian-copilot/blob/4.2.0/apps/obsidian/src/agentMode/ui/renderedDiff/revokeRun.ts#L13-L23) looks for an unambiguous match. | Shell edits can escape review. Cards disappear on reload. Space must retain the change records and handle edits from every supported agent write path. |
| [OpenCode snapshots](https://opencode.ai/docs/snapshots) | A separate Git object store captures eligible files around model steps and leaves the user's Git index alone. | Snapshots may be unavailable. Restoring an affected file can overwrite later changes. |
| [Aider](https://aider.chat/docs/git.html) | By default it commits existing changes separately from its own edits. Its [undo command](https://github.com/Aider-AI/aider/blob/main/aider/commands.py#L509-L590) checks the most recent commit. | The user controls repository commits. A change from an older assignment must remain individually reversible. |
| [Claude Code checkpoints](https://code.claude.com/docs/en/checkpointing#limitations) | Checkpoints cover files changed with built-in editing tools. | Changes made only through shell commands can fall outside the checkpoint. |

Two checks on disposable files with Git 2.53.0 illustrate the distinction. Rename detection recognized a byte-identical move but classified a heavily rewritten move as deletion and creation. A three-way reverse merge with `git merge-file` conflicted when the agent checked a task and the user subsequently changed its date on the same line. Space must undo just the checkbox and retain the new date. Git [infers file moves](https://git-scm.com/book/en/v2/Git-Basics-Recording-Changes-to-the-Repository). Linux [inotify](https://man7.org/linux/man-pages/man7/inotify.7.html) events do not identify the process responsible for a write.

### Agent quality and tool design

Codex already uses tools to edit files. The [agent loop](https://openai.com/index/unrolling-the-codex-agent-loop/) gives the model tool descriptions, arguments and results. Moving the write behind a service can change the model's choices if the available operations, their format, required steps or error feedback change.

- A [Codex CLI experiment with GPT-5.5](https://arxiv.org/abs/2607.10569) found no statistically significant change in pass rate on 100 SWE-bench Mini tasks when using an MCP code execution tool instead of the default tools. The difference was +0.33 percentage points, with p = 0.70. Python and Bash could still write files, and the restriction on native tools was instruction-based. This does not establish parity for a restricted Markdown editor.
- In [OpenAI's GPT-5.1 tests](https://developers.openai.com/cookbook/examples/gpt-5/gpt-5-1_prompting_guide#using-apply_patch), the dedicated freeform patch tool reduced patch failures by 35% relative to the comparison format. This measured individual calls. It gives no percentage estimate for completed Space assignments. The [Codex guide](https://developers.openai.com/cookbook/examples/gpt-5/codex_prompting_guide#tools) recommends preserving the familiar patch format.

## Release checks

The [release suite](../operations/README.md#release-checks) exercises the [five scenarios](#scenarios-that-drive-the-design) and the failure cases below on disposable workspaces. The [verified run](../../backlog/vwht-release.md#outcome) used a forwarded port with the browser and service inside one VM. See [host browser setup](../operations/README.md#host-browser) for a separate host.

- Drop the connection after a task reschedule commits and before the browser receives the reply. Retry the request. Verify the date moved once and there is one change to undo.
- Stop the service during a move that also updates links. Test interruption after the first file replacement and again immediately after the branch advances. Restart and check the files, links, Git index and change card. Repeat with an intervening external edit and verify Space preserves it and reports any conflict.
- Disconnect while typing. Check that the open tab retains the draft and warns before closing. Reconnect after editing the same note externally. Verify the user can compare both versions before saving.
- Close the browser while Codex organizes a folder. Check that a deletion completes before the next question. Reopen the conversation, stop the assignment and verify that a late answer cannot trigger another change. Recover a deleted folder from `Change history` after reloading.
