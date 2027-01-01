# How Codex uses Space

Space gives five private tools to the Codex sessions it starts from Chat or **Search Space**. External agents cannot connect. The [installed core](../../guidance/instructions.md) sets behavior across tools, including how to handle uncertainty, personal guidance and retries. The tools describe their own arguments.

| Tool | What it can do | Example |
| --- | --- | --- |
| `space` | Read files and conversations, request edits and control the window where you asked. | Postpone a task in Markdown and open its source line. |
| `run_script` | Analyze read-only files in an isolated environment. | Count messages in a large export before creating notes. |
| `exec_command` | Start an offline Bash command with an input pipe. | Run a Python filter that reads lines. |
| `write_stdin` | Send text, close the pipe or poll a running command. | Send a keyword and read matching rows. |
| `prepare_image` | Prepare one workspace file or script output for direct viewing. | Inspect a diagram with Codex's `view_image`. |

Only `space` can apply an agent edit. Codex deletions take effect without confirmation, including through `patch`, `invokeView`, undo or redo. You can [review and undo ordinary deletions](../product/workspace.md#deletion-and-recovery) in **Change history**. Only [cleanup of temporary copies](#working-through-a-folder) is irreversible. Codex cannot confirm a manual deletion, save tab snapshots or start assignments.

[Codex capabilities](#codex-capabilities) · [GitHub](#github-repository-reads) · [Action list](#space-actions) · [Window controls](#window-controls) · [Example calls](#from-request-to-result) · [Bulk work](#working-through-a-folder) · [Isolation](#isolation)

## Request context

Follow the arrows from the installation, workspace and browser to [the start of a Codex request](c4/README.md#what-codex-receives-on-each-attempt). Then follow [a tool call](c4/README.md#what-codex-loads-on-demand) to see how Codex gets a full skill, note or SDK reference.

| When | What Space provides | Source |
| --- | --- | --- |
| `thread/start` | The CLI receives the exact [installed core](../../guidance/instructions.md) as developer instructions in `developerInstructions`. | [Codex adapter](../../server/codex.ts) |
| `turn/start` | One JSON request with `assignment`, optional `conversation`, `mode` (`chat` or `search`), `retry`, send-time `context`, `messages`, `completed` and `processed`. Retry can add local `incoming` counts and cleanup operation summaries. | [Assignments](../../server/assignments.ts) |
| Same JSON request | Optional `instructions` with path and text, plus `skills` with names, paths and optional summaries. A missing or blank preference file contributes nothing. Invalid UTF-8, NUL or over 64 KiB stops the attempt for repair. | [Personal guidance](../../server/guidance.ts) and [file format](../product/skills.md#what-codex-receives) |
| During work | The five private tool interfaces, [selected action schemas](#space-actions), skill bodies through `read`, other requested materials and the [SDK](../../sdk/README.md) through offline commands at `/sdk/README.md`. | [MCP](../../server/mcp.ts) and [action handler](../../server/tools.ts) |

For example, after you agree to save a [meeting workflow](../product/skills.md#customize-a-workspace), Codex can use `save` or `patch` on `.space/skills/meeting-notes/SKILL.md`. The next request lists its name, path and optional summary. For meeting notes, Codex can use `read` to get the steps. A separate note lookup can skip that read.

Retry uses the current files, the original request and recorded outcomes, including undo decisions. A skill can guide a choice but cannot grant access.

For a custom view, the `space` tool explains how to discover actions. The `saveCustom` entry points to the SDK. Codex can request just that action’s schema and read the SDK when building the view. See the [signed-in instruction trials](../../backlog/wedr-shorten-space-core-instructions-and/verification.md) for examples.

Run `node --test test/guidance.test.ts` for an [offline example](../../test/guidance.test.ts). For a specific run, subscribe to the in-process Node diagnostics channel `space.context` before sending. The first event identifies the assembled request, source paths and counts. Match later events by `attempt` to see returned Space actions, requested schemas, direct file reads and command tool names. Preparation alone does not prove model delivery. Shell commands are opaque and native model context is outside Space. Space saves no trace. Keep paths and IDs private.

## Codex capabilities

- **Web search** uses [live mode](https://learn.chatgpt.com/docs/config-file/config-basic#web-search-mode). The CLI can send queries outside Space. A search updates progress. The answer can include direct source links. Space does not add raw search events to the transcript.
- **Attachment downloads** use [`downloadAttachment`](#saving-a-web-attachment) inside the existing `space` tool. The main agent can save a public file in the workspace without sending its bytes through the model.
- **Code Mode** runs JavaScript in the CLI's optional host. The five Space tools stay directly callable through MCP. The native shell stays off in the process with the login.
- **Image viewing** starts with `prepare_image` and the file's `path` and `base` revision. Pass the returned path to `view_image`. The CLI sees only selected copies under `/space/images`. Use a workspace-relative path and its inventory revision or a path under `/scratch/` with the lowercase SHA-256 from `sha256sum` as `base`. Only the checked copy is exposed. Images viewed this way reach the model. The CLI and model determine which images they can decode. If viewing fails, use a script to produce a compatible preview or report the gap.
- **Image generation** depends on the model and account. Space takes inline bytes from a completed generation in the main turn and uses `upload` to create a `Generated-<hash>` image at the workspace root. The reply embeds that file. Space ignores private CLI paths. An unsupported or missing result produces a warning.
- **Subagents** run one level deep with up to three helpers. The main thread supplies the task without the full conversation. Space checks the CLI's MCP thread identity. Delegated and unidentified calls can read workspace data, prepare images and use offline commands. They cannot change workspace data, run batches, ask the user or control the window. All threads in an attempt share its scratch area and terminal sessions. Stop revokes them together.

## GitHub repository reads

With the [optional VM setup](../operations/README.md#github-through-codex), Codex calls the hosted GitHub MCP server directly. The `mcp__github` namespace is separate from the five private tools. The [launcher](../../server/codex-sandbox.ts) allows only the following [repository reads](../../server/github.ts), subject to both the configured tool lists and the server's actual catalog.

| Purpose | Tools |
| --- | --- |
| Identify the account and find repositories | `get_me`, `search_repositories` |
| Inspect files and code | `get_file_contents`, `search_code`, `get_file_blame` |
| Investigate history | `list_branches`, `list_commits`, `get_commit`, `search_commits` |
| Check tags and releases | `list_tags`, `get_tag`, `list_releases`, `get_latest_release`, `get_release_by_tag` |

For a [project note](c4/README.md#how-github-history-reaches-a-project-note), the core asks Codex to check the branch, follow commit pages, link evidence and flag gaps. The agent chooses what to read. A main-thread lookup shows **Reading GitHub**. A note edit still goes through `space` with its revision and operation ID. The [offline example](../../test/github-native.test.ts) exercises this path with simulated GitHub and model responses.

## Space actions

Codex asks `space` for the current catalog with `{"action":"actions","argsJson":"{}"}`. Each row gives `name`, `description` and `requiresOperationId`. For argument schemas, send `{"action":"actions","argsJson":"{\"names\":[\"read\",\"search\"]}"}`. Each selected row adds `args` in the requested order. Names must be unique, available and the list nonempty.

| Purpose | Actions |
| --- | --- |
| Discovery, file lists, incoming file references and history | `actions`, `snapshot`, `sources`, `files`, `references`, `detail` |
| Text, file bytes and local images | `read`, `resource`, `attachment` |
| Find passages, note links and tasks or retry skipped files | `search`, `links`, `tasks`, `retryIndex` |
| CSV records, file links and revision-checked row edits | `csv`, `csvLinks`, `editCsv` |
| Markdown and CSV text, targeted edits, checkboxes, dates and earlier note text | `save`, `patch`, `task`, `restore` |
| Folders, moves with link repair, deletion, icons and attachments | `mkdir`, `move`, `delete`, `icon`, `upload`, `downloadAttachment` |
| Read model choices, set a workspace default or change the original chat | `modelSettings`, `setModel`, `chatModel` |
| List views, read defaults, inspect a saved file and save a variant of any view | `views`, `resolveView`, `readView`, `saveView` |
| Built-in sources, new custom views and shared code | `example`, `saveCustom`, `loadSource`, `updateSource` |
| Reverse or restore changes individually or by assignment | `undo`, `redo`, `undoGroup`, `redoGroup` |
| Ask a question, read messages or pin a note in the original chat | `ask`, `transcript`, `pin` |
| Bulk work and document extraction | `enumerate`, `readRange`, `processed`, `document`, `batch` |
| Save selections or permanently clear temporary copies | `copyIncoming`, `cleanupIncoming` |
| Live window | `inspect`, `command`, `invokeView` |

Search, link and task queries report `coverage` and return `next` when more results are available. For [note link passages](../../sdk/README.md#note-links), query `links` by exact `target` for backlinks or `source` for outgoing links. Compare targets with `sources` to find missing notes. Use `references` for verified incoming file or folder references.

Use `files` with `{"folder":"Travel/Italy","recursive":false}` for the [metadata](../../sdk/README.md#files-in-a-folder) of direct files in an ordinary folder. By default it lists all ordinary files under the workspace root, including subfolders. Check `errors` for skipped entries. For a [processing assignment](#working-through-a-folder), use `enumerate` to get revisions, pages and progress, including temporary inputs.

By default, `upload` requires an unused path. With `onConflict: "rename"` the service adds a number if needed. Use `change.paths[0]` for the actual path. The note editor uses this option for [pasted images](../product/notes.md#attachments-and-images). Use `attachment` with `{path}` to read a supported local image up to 20 MiB in an ordinary folder or `.space/attachments/`.

For chat work, `ask` waits for an answer, `transcript` reads a conversation by ID and `pin` sets the destination note or clears it with `null`. The transcript includes the individual messages inside [Activity](../product/codex.md#follow-a-reply), each with its own ID.

### Editing CSV files

Use `search` with `scope: "csv"` or `"all"` for [record matches](../product/search.md#find-a-csv-record). Each CSV hit includes the path, revision, excerpt and zero-based data row and column of the first matching cell. Read the current table before editing. Add one to each index when describing a position to the user.

The [core instructions](../../guidance/instructions.md) tell Codex to prefix CSV file links with `./` or `../`. Use `csvLinks` to check [these paths](../product/workspace.md#link-files-from-csv) on disk. Pass an exact workspace `source` (the table), a `target` (the linked file), or both. Use `missing: true` to find broken links. Each result includes `source`, `rev`, `row`, `column`, `target` and `missing`. Positions use the same zero-based convention as search. Page through `next` and check `coverage.skipped` for tables that could not be checked. The `references` action includes tables when listing files that refer to a verified target.

Use the usual `read` and `save` or `patch` actions for UTF-8 CSV text. Use the current revision as `base`, or `absent` for creation. Space accepts text writes up to 1 MiB at ordinary CSV paths outside `.space/`. Move a download to such a folder before editing it. The text tools can also repair broken quoting and change headers.

For structured data, Codex shares the [record operations](../../sdk/README.md#csv-files) used by views. Call `csv` with `{path}`. Pass the returned revision as `base` and use zero-based source positions. The `editCsv` action can set a cell, update several fields in one row, insert a row or delete a row. Use a fresh operation ID for each change.

For example, `edit: {kind:'updateRow', row:2, changes:[{column:0,value:'Train'},{column:2,value:'130'}]}` updates the third data record. Supply each changed column once. Space checks the entire edit before committing it and records one change for undo. If the revision is stale, read the current file and verify the record again before proposing an edit.

### Saving a web attachment

For a [film note with a poster](c4/README.md#how-a-film-poster-reaches-a-note), the main agent finds a direct public image URL and calls `space` with `action` set to `downloadAttachment`, a stable `op` and the following arguments encoded in `argsJson`.

```json
{"url":"https://images.example.org/film.jpg","name":"Film-2021.jpg"}
```

The example URL is illustrative. Supply a local filename with the right extension, such as `Report.pdf` or `Data.csv`. The [filename check](../../server/attachments.ts) rejects paths, hidden names and the reserved `.view.md` suffix. The service checks the [destination and file](../operations/README.md#public-attachment-downloads) and saves in `.space/attachments/YYYY-MM/` using the request's browser time zone. A collision adds a number. The response contains the change record.

For an applied download, use the returned path in `change.paths[0]`. For example, a note in `Films/` can embed `![Poster](../.space/attachments/2026-12/Film-2021%202.jpg)` or reference `[Programme](../.space/attachments/2026-12/Programme.pdf)`. Cite the source page separately. A failed download returns an error. The core asks Codex to report the gap and keep the source link.

The URL and name identify the request for [retries](#edits-and-retries). The service checks for a completed download before contacting the host. Check the current undo state and any moved paths before linking a replayed result. The note edit is a separate operation.

### Model preferences

Space instructs Codex to change [model or reasoning preferences](../product/codex.md#choose-a-model) only on explicit request. Each change affects future sends and retries. The current attempt keeps its selection.

- Use `modelSettings` with `{}` to read the workspace defaults, their `base` revision and the connected model catalog. Choose a supported `{model, effort}` pair.
- To update a workspace default, call `setModel` with `scope` set to `chat` or `overlay`, the current `base`, and the pair as `choice`. Pass `null` to follow Codex defaults. Supply an operation ID. The change appears in history. For workspace settings, `detail` exposes only icons and validated model preferences to Codex.
- For the original Chat conversation, read its `transcript` and pass its current `codex` pair as `previous` to `chatModel`. Use `null` if absent. Set `choice` to a pair or `null` to follow Chat defaults. This updates conversation metadata like a pin. One-off requests and subagents cannot change a conversation's choice.

## Window controls

`inspect` returns the live revision, tabs, paths with unsaved drafts, selections, panels, filters and custom controls. Both calls below use this `revision`.

- **`command`** sends a nested `action` and its `args` to the browser. Top-level `tasks` queries task data. Use `view` with `implementation` set to `tasks` to open Tasks.
- **`invokeView`** requires an `op` and the active view's exact `instance`, published `name` and `args`. A [named action](../../sdk/README.md#named-operations) can open a note, CSV file or attachment, restore settings, return to a view’s defaults, retry indexing or request an edit once per instance and revision in an attempt. A published attachment open takes only `{path}` and displays the file in Space.

| Window operation | Nested `command` actions |
| --- | --- |
| Navigation, note or CSV mode and history | `open`, `back`, `forward`, `read`, `edit`, `history` |
| Tabs | `newTab`, `activate`, `close`, `reorder` |
| Search, folders, conversations and the visible chat's pin | `search`, `folder`, `setFolders`, `conversation`, `pin` |
| Open a view, set temporary options or restore settings | `view`, `viewSettings`, `resetViewSettings` |
| Panel visibility, `.space` visibility and panel width | `files`, `chat`, `space`, `setWidth` |

Use `newTab` with empty arguments to select a new start page. In `inspect`, its path is `:blank`. It has no document to read, quote or pin. The first ordinary `open` fills that tab. To open a specific document in a separate tab, use `open` with `newTab` set to true.

Changes to Files and Chat visibility and width [survive reload in this browser](design.md#restoring-tabs). Use `setWidth` with `panel` set to `files` or `chat` and `width` in pixels. Zero restores automatic sizing. The `space` command still affects only the current window.

Use `setFolders` with `expand` set to true to expand all available folders or false to collapse the tree. The action preserves panel visibility. `expandedFolders` counts remembered expansions, including nested folders under a closed parent. Use `folder` with a path to show and select one folder.

Use `open` with a workspace path such as `Maps/Route.png` or `Trip/Ticket.pdf` for a [read-only preview](../product/workspace.md#read-files). The browser reads the file on demand. Inspecting the window returns tab information without the preview content. Opening `Data/Costs.csv` starts the [CSV editor](../product/workspace.md#edit-csv-files). The window commands `edit` and `read` switch between source and table. Pinning and passage selections require notes.

For a specific PDF page, pass `{"path":"Trip/Ticket.pdf","page":2}` to the window's `open` command. Count from one and keep the path separate from the page. A Markdown citation in Chat uses `[Ticket](Trip/Ticket.pdf#page=2)`. Inside a note, make the link relative to the note folder.

Use the `history` command with an optional note `path` to open a filtered timeline. Use `views` to list names and implementation IDs. To show the list in Search Space, send the `search` command with `group` set to `Views` and an empty `query`. For any entry, `resolveView` reads its defaults and `view` opens it by `implementation` with optional `settings`. Use `viewSettings` with the full `settings` object to change this tab. Use `resetViewSettings` to restore the current file’s settings or the catalog defaults. Use `open` with a file path for a particular saved variant. For a note passage, pass `{path:source, base:rev, selection:[from,to]}` to `open`. Refresh stale results before retrying.

Use `saveView` with a new `path`, existing `implementation` and current `settings` to create a variant. For independent code, use `saveCustom` with the first file path, a fresh ID, settings, source and optional icon. Read built-in code with `example` (`tasks` or `graph`) and custom code with `loadSource`. Only workspace code can be changed with `updateSource`.

Window controls need a connected browser. In Chat, the original conversation must be visible. A one-off request works with Chat hidden. If the revision changes or a reply is lost, check the window and change history before acting. Repeating an `invokeView` call can fail even with the same operation ID because the view action has already been used.

## From request to result

> Create Plan.md with a Travel heading and “By car” underneath. Open it in a new tab.

Each `space` call names an `action` and passes a JSON object encoded as the string `argsJson`. Here `base` requires a new file, `op` identifies this edit and `requested` marks it as explicit.

```json
{
  "action": "save",
  "argsJson": "{\"path\":\"Plan.md\",\"base\":\"absent\",\"text\":\"## Travel\\nBy car\\n\"}",
  "op": "create-plan",
  "requested": true
}
```

Space checks that the path is free, commits the note and returns a change record. Codex then calls `inspect` with `{}`. Suppose the window reports revision 12.

```json
{
  "action": "command",
  "argsJson": "{\"revision\":12,\"action\":\"open\",\"args\":{\"path\":\"Plan.md\",\"newTab\":true}}"
}
```

Only the browser can acknowledge the new tab. Even if it disconnects, the saved note remains available for review and undo in **Change history**.

For a targeted edit, `patch` takes the current file revision as `base` and one Add, Update or Delete File block. This example replaces a line under a known heading. A conflict requires another read.

```diff
*** Begin Patch
*** Update File: Plan.md
@@
 ## Travel
-By car
+By train
*** End Patch
```

## Restoring a note

Read `snapshot` for the change ID and `detail` for the affected file and versions. Check the current note with `read`. For `restore`, pass `id`, the historical path as `source`, `side` (`before` or `after`), and the current `path` and `base` revision. This replaces the whole text and records one new change with the note’s current filename. If the revision changed, review it again. Resolve any open draft in a connected window first. Use `undo` for a single earlier change.

Codex edits commit immediately. The editor’s temporary writes and their publication are private to the browser and workspace service. Pending user text becomes a separate version before a Codex edit to the same file.

## Edits and retries

- Supply a distinct `op` of 1–96 ASCII letters, digits, hyphens or underscores when `requiresOperationId` is true. If the reply to a direct edit such as `save` is lost, repeat the request with the same ID and arguments. Space rejects changed arguments for a committed ID.
- Set `requested` to true only for explicit requests or for `cleanupIncoming` instructed by an applicable workspace skill. Other edits initially show their diff.
- `delete` removes a file or a folder with all its contents as one change. Space rejects deletion if Git exclusions or the [file size limit](../product/workspace.md#deletion-and-recovery) would block undo.
- [Background work](../product/codex.md#long-running-assignments) can continue without a browser. A call to `ask` waits for your answer. **Stop** revokes access. **Retry** creates a fresh attempt and supplies completed operations with their current undo states.

## Working through a folder

- `enumerate` walks a `folder` in pages of up to 200 files with revisions and completion flags. Set `limit` for smaller pages. Report entries marked `unreadable`, including inaccessible temporary folders. Pass the entire `next` as `cursor`. Restart if the inventory changes.
- `readRange` takes `path`, `base`, an optional zero-based byte `offset` and an optional `length` of 1–4096 bytes. It returns Base64 in `base64`, total `size` and the next offset in `next` while more bytes remain. Use a script for bulk reads. The 32 MiB inline limit for agent `read`, `resource` and `document` calls does not limit total input.
- `document` takes `path`, `base` and optional one-based PDF `page`. Follow `next` as `cursor` for up to 16,000 UTF-16 units per chunk of PDF or UTF-8 text. Scans may require external OCR.
- `processed` records a completed input's `path` and verified `rev` for this assignment.
- `batch` takes 1–100 `items`, each with `action`, object `args` and its own `op` and `requested` where applicable. Check each outcome. Completed edits survive interruption.

### Temporary copies

Only the main agent can save and clear [Incoming files](../product/workspace.md#temporary-files-in-incoming). Use distinct, neutral operation IDs such as `select-1`. Change IDs, operation IDs and Chat text travel in Git. Keep temporary names, revisions and lists of rejected files out of those fields.

1. Enumerate `Incoming/Event` and process each readable file. Use `processed` for the exact revision only after successful review, including deliberate rejections. Space keeps these records locally. Retry can enumerate again to check which revisions still match.
2. Call `copyIncoming` with `path`, the observed revision as `base` and a new ordinary destination as `to`. The service copies the original bytes. Check `change.state`, `change.paths[0]` and `rev`. If a previous copy was undone or moved, check the current files before continuing. Save the gallery with relative links to the saved files and verify every link.
3. Only when instructed by the request or an applicable skill, call `cleanupIncoming` with `requested: true`, `items` of the form `{path, rev}` (1–100 per call) and `results` listing all shared outputs such as `["Events/Gallery.md"]`. The service also checks the assignment’s selected copies. Pass `[]` only for independent processing. Keep the entire set if a shared result is incomplete.
4. Cleanup has **no trash or Undo**. Count only `removed`. Check `changed`, `unprocessed`, `unsaved` and `uncertain` entries before reporting. After an interruption retry the same operation with identical arguments when available. A receipt refers to the original input, even if a replacement now occupies the path.

## Isolation

Space starts a private Model Context Protocol (MCP) connection for each attempt. A local bridge forwards calls over a Unix socket. The CLI allows the five private tools without extra prompts. Space checks each request. There is no public endpoint or change to global Codex settings.

`run_script` takes Bash code in `script`. For interactive input, start `exec_command` with `cmd`. Pass a returned `session_id` to `write_stdin` with optional `chars` and `eof`. Both calls accept `yield_time_ms` and return new output. A numeric exit code ends the session. Up to four sessions can be pending. Pipes support line input. Full-screen terminal programs need a pseudo-terminal, which Space does not provide.

Python, Node and ripgrep can read `/workspace` and the [view SDK](../../sdk/README.md) in `/sdk`. Commands share temporary files in `/scratch` during one attempt. They have no network, Codex login, Git internals or service records. [Limits](../operations/README.md#codex-in-the-vm) are 30 seconds, 512 KiB per output stream and 256 MiB per file written by a command. Stream or resume long reads. Space sets no total input size, count or format limit.
