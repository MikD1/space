# Data model

The [shared types](../../shared/model.ts) describe the durable records. All paths are relative to one folder. Git stores the bytes of each version.

```mermaid
erDiagram
  WORKSPACE ||--o{ FILE : contains
  WORKSPACE ||--o| TAB_LIST : remembers
  TAB_LIST ||--o{ TARGET : orders
  WORKSPACE ||--o| SETTINGS : configures
  FILE ||--o{ TASK : defines
  FILE ||--o| SAVED_VIEW : configures
  SAVED_VIEW }o--o| IMPLEMENTATION : selects
  FILE ||--o| TRANSCRIPT : stores
  TRANSCRIPT ||--o{ MESSAGE : quotes
  TRANSCRIPT o|--o{ ASSIGNMENT : groups
  ASSIGNMENT ||--|{ ATTEMPT : runs
  ASSIGNMENT o|--o{ CHANGE : produces
  FILE }o--o{ FILE : references
  WORKSPACE ||--o{ COMMIT : versions
  COMMIT ||--o| CHANGE : records
  CHANGE }o--o{ FILE : affects
  CHANGE o|--o{ CHANGE : reverses
  WORKSPACE ||--o{ PENDING : recovers
```

| Entity | Durable representation |
|---|---|
| Workspace | Selected directory and repository rooted there |
| File | Current bytes, a directory or an absent path. A content revision identifies an expected version |
| Target | Relative note path or built-in identifier. Duplicates are allowed |
| Tab list | Local JSON in `.space/tabs.md` holds ordered targets, the active index and a move ID for reconciliation |
| Settings | Tracked JSON in `.space/settings.md` maps folder paths to icon names |
| Task | A GFM checkbox identified by path, revision and UTF-16 bracket offset. A valid final calendar suffix supplies the due date |
| Saved view | A `*.view.md` heading and implementation ID with task filters or custom JSON settings and optional source and folder fields |
| Implementation | `.space/views/<id>/` contains `api.md`, `index.html`, `styles.css` and `view.js`. A shared update records affected variant paths. Code stays in the files and Git |
| Transcript | A Markdown file under `.space/chats/` with stable conversation metadata and a title |
| Message | Stable ID, author and quoted Markdown body under a message heading. The [codec](../../shared/search.ts) separates searchable text from metadata |
| Assignment | Tracked JSON in `.space/assignments/<id>.md` holds status, current attempt ID, optional conversation, processed inputs, send digest and change IDs. Incomplete chat work keeps context for retry |
| Attempt | One fresh ID and revocable in-memory binding per run. Git preserves earlier assignment versions |
| Partial output | Local `.space/pending/job-<id>.md` holds the stream between turn boundaries and the working context of an incomplete one-off request |
| Commit | Git object on the workspace branch. The first parent supplies the previous version |
| Change | JSON in `.space/changes/<id>.md` with operation ID, argument hash, origin, time, action, paths, optional assignment, moves and directory lists |
| Reversal | Another change with an inverse target. Group ID and member IDs let Space reconstruct a partial undo and redo only that group |
| Pending | Local journal with the old and candidate commits and expected path states. Recovery runs before new writes |

A first-parent walk joins commits to change records. The latest reversal determines the visible state. A `Kept` reversal records an ambiguous edit or a folder with remaining children without altering those files. External content commits have their own rows. Baseline and service bookkeeping stay outside the timeline.

Service commits at send, pause, answer, completion and interruption keep chat messages and assignment status together. Quotes retain their original text. A linked move repairs the pin, quote path and parsed destinations in the latest transcript. Cards use the committed assignment ID even if the final response was lost. Stopped or interrupted work needs an explicit retry. The service never restores a tool capability from disk.

## Derived search data

The worker owns six SQLite tables in memory. `files` keys a revision and title by path. `passages` and `messages` hold both original and folded text. Passage offsets and message IDs identify results. `headings` and `links` retain source ranges. `tasks` keys each row by path and checkbox offset with indexes for status, date and heading. Removing a file cascades to its dependent rows. Replacements for a Space change share a transaction. The worker reports skipped paths and scan progress separately.
