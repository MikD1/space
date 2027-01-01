# Data model

Git stores permanent versions and the metadata in [changes](../../shared/model.ts) and [completions](../../server/completion.ts). A file reference pairs a workspace-relative path with a revision. The private `/scratch/` namespace belongs to one attempt. [Temporary inputs](design.md#temporary-inputs) and their processing records stay local.

```mermaid
erDiagram
  WORKSPACE ||--o{ FILE : contains
  WORKSPACE ||--o{ TEMPORARY_INPUT : holds
  ASSIGNMENT ||--o| INPUT_PROGRESS : tracks
  TEMPORARY_INPUT ||--o{ INPUT_VERSION : has
  INPUT_PROGRESS }o--o{ INPUT_VERSION : identifies
  INPUT_PROGRESS ||--o{ SAVE_INTENT : records
  SAVE_INTENT }o--|{ INPUT_VERSION : requires
  SAVE_INTENT o|--o| CHANGE : resolves
  WORKSPACE ||--o| TAB_LIST : remembers
  TAB_LIST ||--o{ TARGET : orders
  WORKSPACE ||--o| SETTINGS : configures
  FILE ||--o| PENDING_EDIT : awaits
  FILE ||--o{ CSV_RECORD : contains
  CSV_RECORD }o--o{ FILE : references
  FILE ||--o{ TASK : defines
  FILE ||--o| SAVED_VIEW : configures
  WORKSPACE o|--o{ IMPLEMENTATION : stores
  INSTALLATION o|--|{ IMPLEMENTATION : ships
  SAVED_VIEW }o--o| IMPLEMENTATION : selects
  FILE ||--o| PERSONAL_GUIDANCE : supplies
  FILE ||--o| TRANSCRIPT : stores
  TRANSCRIPT ||--o{ MESSAGE : quotes
  TRANSCRIPT o|--o{ ASSIGNMENT : groups
  ASSIGNMENT ||--|{ ATTEMPT : runs
  ATTEMPT ||--o{ SCRATCH_FILE : owns
  ASSIGNMENT o|--o{ CHANGE : produces
  FILE }o--o{ FILE : references
  WORKSPACE ||--o{ COMMIT : versions
  COMMIT ||--o| CHANGE : records
  COMMIT ||--o| COMPLETION : records
  ASSIGNMENT ||--o| COMPLETION : has
  CHANGE ||--o{ FILE_VERSION : records
  FILE ||--o{ FILE_VERSION : has
  CHANGE o|--o{ CHANGE : reverses
  WORKSPACE ||--o{ PENDING : recovers
```

| Entity | Representation and lifetime |
|---|---|
| Workspace | Selected directory and repository rooted there |
| Temporary input | A regular file under the root `Incoming/`. Its revision identifies the device, inode, nanosecond change and modification times and byte length. It can change even if the bytes stay identical |
| Input progress | Local [`.space/pending/incoming-<id>.json`](../../server/incoming.ts) holds processed input versions, save intents, cleanup receipts and an optional active claim. A claimed file temporarily occupies `.space/pending/cleanup-<token>`. Successful completion clears the local record |
| Save intent | The destination, Incoming paths and revisions, operation fingerprint and any previous matching change ID. A successful save adds its own change ID. Recovery can reconcile a pending save against Git |
| Scratch file | Private bytes identified by path and content digest during an attempt. A verified copy outside the script mounts supplies the selected result. Temporary paths and dependency lists stay out of change metadata |
| File and version | A workspace path can hold a file, a directory or be absent. An ordinary file’s revision is the SHA-256 digest of its bytes. Git records a blob and mode at the path. The commit and first parent supply the saved and previous versions |
| [CSV record](design.md#csv-files) | A positional array of strings derived from the file. The first record gives the header. The SDK maps names to original column positions. One edit can address several columns in the same path, revision and zero-based data row. Only the CSV bytes persist |
| [Attachment](design.md#documents-and-images) | A regular file that notes and CSV records can reference. Pasted images and Codex web downloads use `.space/attachments/YYYY-MM/`. Several notes can share one file |
| Target | `file:<path>` for all files, `blank` for the start page, `history` or `view:<id>` for a catalog entry such as `view:tasks`. Duplicates are allowed |
| Tab list | Local `.space/tabs.json` stores ordered targets, the active index and a move ID for reconciliation. An empty list has index `-1` |
| Settings | Tracked `.space/settings.json` holds folder icons and optional `codex.chat` and `codex.overlay` pairs. Each pair stores a model identifier and effort |
| Task | A GFM checkbox identified by path, revision and UTF-16 bracket offset. A valid final calendar suffix supplies the due date |
| Saved view | The variant name comes from the filename without `.view.md`. The file holds a view ID and a JSON settings object. References in `source`, `folder` and `sources` follow moves |
| Installation | Space supplies Tasks and Knowledge Graph under `sdk/examples/<id>/` |
| Implementation | The directory name gives the ID. Each installed view or workspace view in `.space/views/<id>/` has `view.md` (name, API version, icon and defaults), `index.html`, `styles.css` and `view.js`. An edit to shared custom code records the affected variant paths |
| Personal guidance | Optional tracked Markdown at `.space/instructions.md` and `.space/skills/<name>/SKILL.md`. The catalog is derived on each attempt. The [core](../../guidance/instructions.md) lives in the installation |
| Transcript | A Markdown file under `.space/chats/` with a title, stable ID, optional pin and optional `codex` pair in its header. Omitting the pair follows the current Chat default |
| Message | Stable ID, author and quoted Markdown body. The [codec](../../shared/search.ts) keeps the assignment, quotation, optional assistant phase, question flag and activity group boundary separate from searchable text |
| Assignment | Tracked `.space/assignments/<id>.json` holds unfinished work and any chat context for retry. On success the final commit removes this file and stores the result in its `completion` field |
| Completion | Assignment and attempt IDs, optional conversation ID, time, status, request digest, processed permanent inputs and the IDs of changes and unsolicited edits |
| Attempt | One fresh ID and revocable in-memory binding per run. Git preserves earlier assignment versions |
| Partial output | Local `.space/pending/job-<id>.json` holds ordered Chat messages between turn boundaries or the text and working context of an incomplete one-off request |
| Commit | Git object on the workspace branch. The first parent supplies the previous version |
| Change | The `change` field of a [`Space-Change` trailer](../../server/change-record.ts) stores change and operation IDs, argument hash, origin, time, action, paths, optional assignment, moves and directory lists. A `create` or `replace` records the destination and `savedRev`. The `incoming` flag identifies saves that need local evidence before cleanup |
| Reversal | Another change with an inverse target. Group ID and member IDs let Space reconstruct a partial undo and redo only that group |
| Pending note or CSV edit | Excluded `.space/pending/draft-<path digest>.json` holds the latest accepted text, base and resulting revisions, branch, starting commit, original blob and mode, writer, deadline, change ID, window sequence number and request hash. A single `draft.json` stages the next replacement |
| Pending | Local [`.space/pending/write.json`](../../server/store.ts) holds the original and candidate commits, expected path states and any initial checkpoint identity and digest. Whole-file writes also record installation identities. A history-only publication leaves live bytes untouched during recovery |

The [tab codec](../../shared/tabs.ts) prefixes every file path so `file:history` opens the file named `history`, while `history` opens Change history. The saved target contains no preview data.

The first-parent history supplies the timeline and operation IDs. Merges contribute one combined external change. Space reads completions across reachable branches, including requests that made no edits. A duplicate operation or change ID cannot replace the original undo target. The latest reversal determines the visible state. A `Kept` reversal records an ambiguous edit or a folder with remaining children without altering those files. External content commits have their own rows. Baseline and service bookkeeping stay outside the timeline.

Service commits keep chat messages and assignment state together at send, pause, answer, completion and interruption. Quotes retain their original text. A linked move repairs the pin, quote path and parsed destinations in the latest transcript. Cards use the committed assignment ID even if the final response was lost. Stopped or interrupted work needs an explicit retry. The service never restores a tool capability from disk.

The [model catalog](design.md#model-selection) lives in memory. Only explicit choices travel with the workspace. Without an explicit pair, Space follows the current defaults. Conversation metadata stays out of searchable message text.

An unaccepted one-off draft stays in the window while the user corrects the choice in Settings. The browser tab stores only the latest accepted one-off assignment ID in `sessionStorage` to find a failed request after reload. The service keeps its recoverable content in the local checkpoint.

## Browser preferences

Each browser profile keeps panel preferences in `localStorage` under `space:panels:<root>`. The session supplies `root`, a digest of the workspace path. Within the current origin, the record holds optional visibility flags for Files and Chat, preferred widths in pixels (zero for automatic sizing), the last resized side and the active overlay. The service receives live window state for inspection. Panel preferences stay out of workspace files and backups.

## Derived search data

The worker owns seven SQLite tables in memory. `files` keys a revision and title by path. `passages` and `messages` hold both original and folded text. Passage offsets and message IDs identify results. `records` holds the original and folded cell values of each CSV data row keyed by path and zero-based position. A NUL between cells prevents matches across fields. The first matching cell supplies the column. `headings` retains source ranges. A `links` row identifies one use of a note link by source path and UTF-16 start offset. It holds the end offset, exact target path, excerpt and label range within that excerpt. A target index supports backlinks, including queries for an unresolved path. The source revision comes from `files`. `tasks` keys each row by path and checkbox offset with indexes for status, date and heading. Removing a file cascades to its dependent rows. Replacements for a Space change share a transaction. The worker reports skipped paths and scan progress separately.
