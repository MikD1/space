# Data model

The [shared types](../../shared/model.ts) describe the durable records. All paths are relative to one folder. Git stores the bytes of each version.

```mermaid
erDiagram
  WORKSPACE ||--o{ FILE : contains
  WORKSPACE ||--o| TAB_LIST : remembers
  TAB_LIST ||--o{ TARGET : orders
  WORKSPACE ||--o| SETTINGS : configures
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
| Commit | Git object on the workspace branch. The first parent supplies the previous version |
| Change | JSON in `.space/changes/<id>.md` with operation ID, argument hash, origin, time, action, paths, optional assignment, moves and directory lists |
| Reversal | Another change with an inverse target. Group ID and member IDs let Space reconstruct a partial undo and redo only that group |
| Pending | Local journal with the old and candidate commits and expected path states. Recovery runs before new writes |

A first-parent walk joins commits to change records. The latest reversal determines the visible state. External content commits have their own rows. Baseline and service bookkeeping stay outside the timeline.
