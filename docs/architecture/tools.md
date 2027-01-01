# How Codex uses Space

Space gives five private tools to the Codex sessions it starts from Chat or **Search Space**. External agents cannot connect. The [installed core](../../guidance/instructions.md) sets behavior across tools, including how to handle uncertainty, personal guidance and retries. The tools describe their own arguments.

| Tool | What it can do | Example |
| --- | --- | --- |
| `space` | Read files and conversations, request edits and control the window where you asked. | Postpone a task in Markdown and open its source line. |
| `run_script` | Read workspace files and build temporary results offline. | Combine scans into a PDF in `/scratch/`. |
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
| `turn/start` | One JSON request with `assignment`, optional `conversation`, `mode` (`chat` or `search`), `retry`, send-time `context`, `messages`, `completed` and `processed`. Retry can add local `incoming` counts, pending destinations and cleanup summaries. | [Assignments](../../server/assignments.ts) |
| Same JSON request | Optional `instructions` with path and text, plus `skills` with names, paths and optional summaries. A missing or blank preference file contributes nothing. Invalid UTF-8, NUL or over 64 KiB stops the attempt for repair. | [Personal guidance](../../server/guidance.ts) and [file format](../product/skills.md#what-codex-receives) |
| During work | The five private tool interfaces, [selected action schemas](#space-actions), skill bodies through `read`, other requested materials and the [SDK](../../sdk/README.md) through offline commands at `/sdk/README.md`. | [MCP](../../server/mcp.ts) and [action handler](../../server/tools.ts) |

For example, after you agree to save a [meeting workflow](../product/skills.md#customize-a-workspace), Codex can use `patch` to add or edit `.space/skills/meeting-notes/SKILL.md`. The next request lists its name, path and optional summary. For meeting notes, Codex can use `read` to get the steps. A separate note lookup can skip that read.

Retry uses the current files, the original request and recorded outcomes, including undo decisions. A skill can guide a choice but cannot grant access.

The `space` tool recommends requesting schemas by name. For example, `saveCustom` points to the local SDK. A normal note lookup needs neither the SDK nor the entire action list. See the [signed-in trials and size comparison](../../backlog/fw88-minimize-space-guidance-with/verification.md).

Run `node --test test/guidance.test.ts` to [measure UTF-8 bytes offline](../../test/guidance.test.ts). It separates the core, five tool definitions, an empty-workspace request and on-demand reads. The CLI controls formatting and model context.

To trace an attempt, subscribe to the in-process Node diagnostics channel `space.context` before sending. Match the request, source paths and counts by `attempt` with later events for actions, schemas, folders, file reads and command tool names. Preparation alone does not prove delivery. Shell commands are opaque. Space saves no trace. Keep paths and IDs private.

## Codex capabilities

- **Web search** uses [live mode](https://learn.chatgpt.com/docs/config-file/config-basic#web-search-mode). The CLI can send queries outside Space. A search updates progress. The answer can include direct source links. Space does not add raw search events to the transcript.
- **Attachment downloads** use [`downloadAttachment`](#saving-a-web-attachment) inside the existing `space` tool. The main agent can save a public file in the workspace without sending its bytes through the model.
- **Code Mode** runs JavaScript in the CLI's optional host. The five Space tools stay directly callable through MCP. The native shell stays off in the process with the login.
- **Image viewing** starts with `prepare_image` and the file's `{path, rev}` reference from `stat`. Pass the returned path to `view_image`. The CLI sees only selected copies under `/space/images`. A script can also supply the lowercase SHA-256 from `sha256sum` as `rev` for a file in `/scratch/`. Images viewed this way reach the model. The CLI and model determine which images they can decode. If viewing fails, use a script to produce a compatible preview or report the gap.
- **Image generation** depends on the model and account. Space checks the inline image bytes from a completed generation in the main turn and uses `create` to save a `Generated-<hash>` image at the workspace root. The reply embeds that file. Space ignores private CLI paths. An unsupported or missing result produces a warning.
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
| Discovery, notes, file references and history | `actions`, `snapshot`, `sources`, `references`, `detail` |
| Whole files, including binary data | `files`, `stat`, `read`, `create`, `replace`, `move`, `delete` |
| Find passages, note links and tasks or retry skipped files | `search`, `links`, `tasks`, `retryIndex` |
| CSV records, file links and revision-checked row edits | `csv`, `csvLinks`, `editCsv` |
| Targeted text edits, checkboxes, dates and earlier note text | `patch`, `task`, `restore` |
| Folders, icons and attachments | `mkdir`, `icon`, `attachment`, `downloadAttachment` |
| Read model choices, set a workspace default or change the original chat | `modelSettings`, `setModel`, `chatModel` |
| List views, read defaults, inspect a saved file and save a variant of any view | `views`, `resolveView`, `readView`, `saveView` |
| Built-in sources, new custom views and shared code | `example`, `saveCustom`, `loadSource`, `updateSource` |
| Reverse or restore changes individually or by assignment | `undo`, `redo`, `undoGroup`, `redoGroup` |
| Ask a question, read messages or pin a note in the original chat | `ask`, `transcript`, `pin` |
| Bulk work, document extraction and permanent cleanup | `processed`, `document`, `batch`, `cleanupIncoming` |
| Live window | `inspect`, `command`, `invokeView` |

Search, link and task queries report `coverage` and return `next` when more results are available. For [note link passages](../../sdk/README.md#note-links), query `links` by exact `target` for backlinks or `source` for outgoing links. Compare targets with `sources` to find missing notes. Use `references` for verified incoming file or folder references.

### File operations

- `files` lists a page of [metadata](../../sdk/README.md#files-in-a-folder). By default it lists ordinary files under the workspace root, including subfolders. Use `{"folder":"Travel/Italy","recursive":false}` for direct files. Check `errors` for skipped entries and continue with `next` as `cursor`. Use [inventory mode](#working-through-a-folder) for processing progress.
- `stat` takes `{path}` and returns `{ref, size, mtimeMs}`. Both `stat` and `read` return the file reference `ref` as `{path, rev}`. Keep that revision for the rest of the operation.
- `read` accepts a path or a file reference. It returns UTF-8 `text` by default, or Base64 [byte ranges](#working-through-a-folder) with `as: "bytes"`. For a supported local image up to 20 MiB in an ordinary folder or `.space/attachments/`, `attachment` accepts `{path}`.
- `create` takes `{path, from}` and requires an unused destination. `replace` takes `{path, rev, from}` and keeps the inspected path even if a Markdown heading changes. A naming conflict, stale version or open draft requires review. Both actions return `{change, rev}`.
- `from` can be a file reference, `{text}` or `{base64}`. A file reference copies the bytes directly. Only [script results](#saving-a-script-result) require an additional `inputs` array.
- `move` takes `{path, rev, to}` and repairs verified links in one change. `delete` takes `{path, rev}` and leaves references in place. Both support directories using the directory revision from `snapshot`.

Paths are relative to the workspace except for this attempt's `/scratch/`. The agent can also read root `Incoming/`, personal guidance, shared attachments and user material under `.space/Sources/`. General creates and replacements target ordinary files. Use `patch` for instructions and skills. View code and settings have dedicated operations.

### Conversation controls

For chat work, `ask` waits for an answer, `transcript` reads a conversation by ID and `pin` sets the destination note or clears it with `null`. The transcript includes the individual messages inside [Activity](../product/codex.md#follow-a-reply), each with its own ID.

### Editing CSV files

Use `search` with `scope: "csv"` or `"all"` for [record matches](../product/search.md#find-a-csv-record). Each CSV hit includes the path, revision, excerpt and zero-based data row and column of the first matching cell. Read the current table before editing. Add one to each index when describing a position to the user.

The [core instructions](../../guidance/instructions.md) tell Codex to prefix CSV file links with `./` or `../`. Use `csvLinks` to check [these paths](../product/workspace.md#link-files-from-csv) on disk. Pass an exact workspace `source` (the table), a `target` (the linked file), or both. Use `missing: true` to find broken links. Each result includes `source`, `rev`, `row`, `column`, `target` and `missing`. Positions use the same zero-based convention as search. Page through `next` and check `coverage.skipped` for tables that could not be checked. The `references` action includes tables when listing files that refer to a verified target.

Use `read` and `patch` to correct a header or repair quoting in a UTF-8 CSV. Use `create` or `replace` for whole files, including tables over the 1 MiB editor limit. Copy or move a downloaded CSV into an ordinary folder before editing it.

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

`inspect` returns the live revision, tabs, paths with unsaved drafts, selections, panels, filters and custom controls. Both calls below use this `revision`. The `command` schema declares it once alongside the allowed pairs of `action` and `args`.

- **`command`** sends a nested `action` and its `args` to the browser. Top-level `tasks` queries task data. Use `view` with `implementation` set to `tasks` to open Tasks.
- **`invokeView`** requires an `op` and the active view's exact `instance`, published `name` and `args`. A [named action](../../sdk/README.md#named-operations) can open a note, CSV file or attachment, restore settings, return to a view’s defaults, retry indexing or request one exact edit, including a file save, move or deletion. Opening or refreshing a view authorizes reads only. A published attachment open takes only `{path}` and displays the file in Space.

| Window operation | Nested `command` actions |
| --- | --- |
| Navigation, note or CSV mode and history | `open`, `back`, `forward`, `read`, `edit`, `history` |
| Tabs | `newTab`, `activate`, `close`, `reorder` |
| Search, folders, conversations and the visible chat's pin | `search`, `folder`, `setFolders`, `conversation`, `pin` |
| Open a view, set temporary options or restore settings | `view`, `viewSettings`, `resetViewSettings` |
| Panel visibility, `.space` visibility and panel width | `files`, `chat`, `space`, `setWidth` |

Use `newTab` with empty arguments to select a new start page. In `inspect`, its path is `:blank`. It has no document to read, quote or pin. The first ordinary `open` fills that tab. To open a specific document in a separate tab, use `open` with `newTab` set to true.

Changes to Files and Chat visibility and width [survive reload in this browser](design.md#restoring-tabs). Use `setWidth` with `panel` set to `files` or `chat` and `width` in pixels. Zero restores automatic sizing. The `space` command still affects only the current window.

Use `setFolders` with `expand` set to true to expand all available folders or false to collapse the tree. The action preserves panel visibility. `expandedFolders` counts remembered expansions, including nested folders under a closed parent. Use `folder` with a path to show and select one folder. Both commands follow the [Files panel](../product/workspace.md#temporary-files-in-incoming) and skip the root `Incoming/` tree while it contains no files.

Use `open` with a workspace path such as `Maps/Route.png` or `Trip/Ticket.pdf` for a [read-only preview](../product/workspace.md#read-files). The browser reads the file on demand. Inspecting the window returns tab information without the preview content. Opening `Data/Costs.csv` starts the [CSV editor](../product/workspace.md#edit-csv-files). The window commands `edit` and `read` switch between source and table. Pinning and passage selections require notes.

For a specific PDF page, pass `{"path":"Trip/Ticket.pdf","page":2}` to the window's `open` command. Count from one and keep the path separate from the page. A Markdown citation in Chat uses `[Ticket](Trip/Ticket.pdf#page=2)`. Inside a note, make the link relative to the note folder.

Use the `history` command with an optional note `path` to open a filtered timeline. Use `views` to list names and implementation IDs. To show the list in Search Space, send the `search` command with `group` set to `Views` and an empty `query`. For any entry, `resolveView` reads its defaults and `view` opens it by `implementation` with optional `settings`. Use `viewSettings` with the full `settings` object to change this tab. Use `resetViewSettings` to restore the current file’s settings or the catalog defaults. Use `open` with a file path for a particular saved variant. For a note passage, pass `{path:source, base:rev, selection:[from,to]}` to `open`. Refresh stale results before retrying.

Use `saveView` with a new `path`, existing `implementation` and current `settings` to create a variant. For independent code, use `saveCustom` with the first file path, a fresh ID, settings, source and optional icon. Read built-in code with `example` (`tasks` or `graph`) and custom code with `loadSource`. Only workspace code can be changed with `updateSource`.

Window controls need a connected browser. In Chat, the original conversation must be visible. A one-off request works with Chat hidden. If the revision changes or a reply is lost, check the window and change history before acting. Repeating an `invokeView` call can fail even with the same operation ID because the view action has already been used.

## From request to result

> Create Plan.md with a Travel heading and “By car” underneath. Open it in a new tab.

Each `space` call names an `action` and passes a JSON object encoded as the string `argsJson`. Here `create` requires a free path, `op` identifies this edit and `requested` marks it as explicit.

```json
{
  "action": "create",
  "argsJson": "{\"path\":\"Plan.md\",\"from\":{\"text\":\"## Travel\\nBy car\\n\"}}",
  "op": "create-plan",
  "requested": true
}
```

Space checks that the path is free, commits the note and returns the change and file revision. Codex then calls `inspect` with `{}`. Suppose the window reports revision 12.

```json
{
  "action": "command",
  "argsJson": "{\"revision\":12,\"action\":\"open\",\"args\":{\"path\":\"Plan.md\",\"newTab\":true}}"
}
```

Only the browser can acknowledge the new tab. Even if it disconnects, the saved note remains available for review and undo in **Change history**.

For a targeted edit, `patch` takes one Add, Update or Delete File block. Pass `ref.rev` as `base` for a current file or `absent` for Add. This example replaces a line under a known heading. A conflict requires another read.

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

Codex edits commit immediately. The editor’s temporary writes and their publication are private to the browser and workspace service. Resolve any conflicting user draft before a whole-file replacement.

## Edits and retries

- Supply a distinct `op` of 1–96 ASCII letters, digits, hyphens or underscores when `requiresOperationId` is true. If the reply to a direct edit is lost, retry with the same ID and arguments. Space checks prior changes before opening the source and rejects changed arguments for a committed ID. Across attempts, the digest identifies a rebuilt script result even when its temporary filename changes.
- Set `requested` to true only for explicit requests or for `cleanupIncoming` instructed by an applicable workspace skill. Other edits initially show their diff.
- `delete` removes a file or a folder with all its contents as one change. Space rejects deletion if Git exclusions or the [file size limit](../product/workspace.md#deletion-and-recovery) would block undo.
- [Background work](../product/codex.md#long-running-assignments) can continue without a browser. A call to `ask` waits for your answer. **Stop** revokes access. **Retry** creates a fresh attempt and supplies completed operations with their current undo states.

## Working through a folder

- Use `files` with `inventory: true` and a `folder` for up to 200 entries per page. Each entry has `path`, `rev` and `processed`. Report entries marked `unreadable`, including inaccessible temporary folders. Set `limit` for smaller pages. Pass the entire `next` as `cursor`. Restart if the inventory changes.
- Use `read` with `as: "bytes"`, a zero-based byte `offset` and optional `length` of 1–4096 bytes. It returns `ref`, `size`, `offset`, `base64` and, while more bytes remain, `next`. Supply `ref.rev` as `rev` and `next` as `offset` on continuation. The 32 MiB inline ceiling for agent text reads and `document` leaves incremental reads available.
- `document` takes `path`, `rev` and an optional one-based PDF `page`. Follow `next` as `cursor` for up to 16,000 UTF-16 units per chunk of PDF or UTF-8 text. This also works on scratch output. Scans may require OCR.
- `processed` records a completed input’s `{path, rev}` after successful review, including deliberate rejections. Space keeps Incoming progress local to the assignment. Scratch progress expires with the attempt.
- `batch` takes 1–100 `items`, each with `action`, object `args` and its own `op` and `requested` where applicable. Check each outcome. Completed edits survive interruption.

### Saving a script result

Only the main agent can save selected results. Use distinct, neutral operation IDs such as `select-1`. Change IDs, operation IDs and Chat text travel in Git. Keep temporary names, revisions and lists of rejected files out of those fields.

1. Capture input references before processing, for example with `files` in inventory mode for `Incoming/May`. For an intended replacement, capture the destination with `stat` too.
2. Build the PDF and previews in `/scratch/` with an [offline command](#isolation). Check the result. Get the PDF reference with `stat` at `/scratch/May.pdf`.
3. Call `create` with `{path: "Reports/May.pdf", from: pdf, inputs: scans}`, where `pdf` and each element of `scans` are references. List every input the script used. Space verifies declared dependencies and cannot infer them from arbitrary code. Pass `[]` for independent output. For `replace`, also pass the destination’s original `rev`. If the PDF is itself an input, include that same destination reference in `inputs`.
4. To keep an original, use `create` with `{path: "Reports/First.jpg", from: scan}`. Omit `inputs` for direct copies. Check `change.state`, `change.paths`, any `change.currentPaths` and `rev` before linking the saved files.

**Retry** checks completed changes and their undo states. Check `incoming.pending` for unresolved destinations after reconciliation with Git. Rebuild only missing output. A successful save to the same destination with the same set of Incoming revisions resolves a pending save even if the new output differs. Use a new operation ID for changed content. See the [offline PDF and retry tests](../../test/agent-scratch.test.ts).

### Temporary copies

Saving leaves [Incoming files](../product/workspace.md#temporary-files-in-incoming) in place. Only on a separate user or applicable skill instruction, call `cleanupIncoming` with `requested: true`, `items` of the form `{path, rev}` (1–100 per call) and `results` listing all shared outputs such as `["Events/Gallery.md"]`. Pass `[]` only for independent processing.

Space checks each associated output and shared result against the applied change, the working file and Git HEAD. It keeps inputs when verification fails, including on an unresolved save, missing evidence or a conflicting draft. For successive saves to a path, the latest applied result covers only its declared inputs. Keep the whole set for an incomplete shared result. Independent successful sets remain eligible.

Cleanup has **no trash or Undo**. Count only `removed`. Check `changed`, `unprocessed`, `unsaved` and `uncertain` entries before reporting. Retry an interrupted operation with identical arguments when available. A receipt refers to the original input even if a replacement now occupies the path.

## Isolation

Space starts a private Model Context Protocol (MCP) connection for each attempt. A local bridge forwards calls over a Unix socket. The CLI allows the five private tools without extra prompts. Space checks each request. There is no public endpoint or change to global Codex settings.

`run_script` takes Bash code in `script`. For interactive input, start `exec_command` with `cmd`. Pass a returned `session_id` to `write_stdin` with optional `chars` and `eof`. Both calls accept `yield_time_ms` and return new output. A numeric exit code ends the session. Up to four sessions can be pending. Pipes support line input. Full-screen terminal programs need a pseudo-terminal, which Space does not provide.

Python, Node and ripgrep can read `/workspace` and the [view SDK](../../sdk/README.md) in `/sdk`. Commands share temporary files in `/scratch` during one attempt. They have no network, Codex login, Git internals or service records. [Limits](../operations/README.md#codex-in-the-vm) are 30 seconds, 512 KiB per output stream and 256 MiB per file written by a command. Stream or resume long reads. Space sets no total input size, count or format limit.
