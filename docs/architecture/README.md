# Space architecture

One Node.js service runs in a Linux VM and serves one workspace. The browser connects over a forwarded loopback port. The workspace holds Markdown documents, CSV files and JSON state. Git commits carry file versions, change details and completed assignments. Closing the browser leaves the service and its accepted assignments running.

[System diagrams](c4/README.md) · [Data model](data-model.md) · [Decisions](decisions.md) · [Technical design](design.md)

## How notes and CSV files are saved

The browser sends the text after a second of quiet or about two seconds of typing. The service writes the file and a local recovery record. Other windows can read those changes immediately. Markdown updates also reach search. The service records one Git version per changed five-minute interval and any remaining changes when editing ends. Each version appears in Change history. Restoring a Markdown version adds a new commit at the note’s current path.

The [CSV editor](design.md#csv-files) shares a single text draft between the table and source. [A view edits a record](c4/README.md#how-a-view-updates-a-csv-record) against a saved revision. The service commits all changed fields in that row together. One undo restores the edit.

## How Codex works

[What reaches Codex on each attempt](c4/README.md#what-codex-receives-on-each-attempt) · [What Codex loads on demand](c4/README.md#what-codex-loads-on-demand)

Suppose you ask, “Record our decision in the trip plan.”

1. Space captures the conversation, pinned destination, active view and any quote you sent. It resolves the [model and reasoning effort](design.md#model-selection) for this attempt and starts a temporary Codex thread.
2. Space supplies the [core](../../guidance/instructions.md) and a separate request with any [personal preferences and skill summaries](../product/skills.md). Codex can read a relevant skill or ask which plan you mean.
3. Codex uses the [private tools](tools.md). It can read the note and request a targeted patch through `space`. Scripts and terminal commands run separately with read-only workspace access and no network. The model service handles web search. The VM service can [download a requested attachment](c4/README.md#how-a-film-poster-reaches-a-note) directly into the workspace.
4. The service checks the revision, commits the edit and shows it in the conversation and **Change history**. Both point to the same change. Undo from either place preserves subsequent edits when Space can identify the original change safely.

Codex can delete files and folders without an open window or a separate confirmation. Space records deletions of permanent files for undo. **Stop** revokes the attempt's tools. **Retry** checks what already succeeded. Window commands need the originating browser and its current state.

The [file contract](../../design.md#one-file-contract) covers the editor, views and main agent. A reference identifies a path and revision. Space verifies each source and destination and keeps successful writes reversible. For example, [a script can build a PDF](c4/README.md#how-a-script-saves-a-pdf) from scans. The agent can publish it from private scratch with the original input references.

For an [event gallery](c4/README.md#how-incoming-files-become-a-gallery), Codex reads temporary copies in the root `Incoming/` folder. Scripts can stream the files and provide private previews. The service commits selected copies and the gallery through ordinary history. [Requested cleanup](design.md#temporary-inputs) permanently deletes processed inputs without Undo.

A [gallery that follows a folder](c4/README.md#how-a-gallery-follows-a-folder) works offline from saved files. The service lists metadata, the view requests images for the current page and the browser opens the selected file. A folder change refreshes the affected collection without an agent run.

For a [project timeline from GitHub](c4/README.md#how-github-history-reaches-a-project-note), the service checks the VM account’s Codex configuration and the token variable it names. The CLI can read files and commits directly from GitHub’s read-only MCP server. The model receives the results. The note uses the same edit and undo path as the trip plan.

## Where the work happens

| Part | Responsibility |
| --- | --- |
| Browser | React and CodeMirror hold drafts, tabs and navigation. The active [file preview](design.md#documents-and-images) reads bounded content at the current revision. PDF.js renders PDF pages locally. Each window receives a fresh snapshot on reconnect and live updates over WebSocket. |
| Workspace service | Validates actions from the browser and Codex. Moves repair Markdown links and explicit CSV paths. Operation IDs prevent a lost reply from causing a duplicate write. |
| Search worker | Rebuilds an in-memory SQLite index from notes, chat transcripts and CSV records. Reports incomplete coverage while indexing. Links and tasks point to occurrences in a specific note revision. |
| [Views](design.md#view-files) | Each isolated frame has its own SDK. The browser reports changes to queried sources and checks named actions against the input or agent request. [Watches](../../sdk/README.md#watch-data) reuse unchanged reads while the view stays open. |
| Codex integration | Starts a temporary main thread and optional subagents. The CLI handles web search, Code Mode and images. Space limits subagents to analysis, saves generated images with `create` and owns change records. |

## Further reading

- For a walkthrough, run `npx -y likec4 build docs/architecture/c4 --output-single-file --use-hash-history -o test-results/architecture` from the repository root. Open `test-results/architecture/index.html`, choose a dynamic view and select **Start**.
- [Request context](tools.md#request-context) shows which sources reach Codex and how to trace one attempt.
- [Data ownership](design.md#data-ownership) and [recovery](design.md#saving-and-recovery) explain what survives interruption, a folder copy or a clone.
- [View SDK](../../sdk/README.md) covers the browser API shared by all views.
- [Operations](../operations/README.md) covers installation and backups. The [release report](../../backlog/vwht-release.md#outcome) lists verified workflows and limits.
