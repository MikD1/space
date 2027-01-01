---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2027-01-01
---
# Keep Incoming files outside Git

## Summary

Give each workspace an `Incoming/` folder for temporary copies of files the user keeps elsewhere. Someone can put all the photos from an event there and ask Codex to review them without committing the collection to Git. See the [agreed workflow and offline checks](wz84-keep-incoming-files-outside-git/product.md).

## Decisions

- Reserve only the top-level Incoming folder. Folders with the same name elsewhere keep their usual behavior.
- Mark it as temporary in Files. Keep its contents out of search and task lists.
- Keep the inputs and progress records local from the first scan. Opening the folder starts no agent work.
- Preserve the original material outside Space. A full directory backup includes Incoming and a Git clone omits it.
- Adopt one new behavior without a migration or compatibility mode.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Start here. Implement the [folder rules](wz84-keep-incoming-files-outside-git/product.md#bring-files-into-space) and the local inventory used by [euaq](euaq-let-codex-process-large-inputs-and.md), [caas](caas-copy-selected-incoming-files-into.md) and [ff5d](ff5d-permanently-clear-processed-files-from.md).

```mermaid
flowchart TD
  User[Copies on disk] --> Incoming[Incoming]
  Incoming --> Files[Files panel]
  Incoming -->|Read| Agent[Codex]
  Agent --> Script[Offline scripts]
  Script --> Preview[Previews outside Git]
  Agent -->|Request changes| Service[Space service]
  Service -->|Copy selection| Saved[Saved files]
  Saved --> Git[Git history and Undo]
  Service -->|Requested cleanup| Cleanup[Permanent deletion from Incoming]
```

- Establish a repository-local exclusion before baseline capture. Independently exclude the root and all descendants from Space publication, including external observations, mutations, moves, link repair and recovery. Reject unsafe paths and aliases. Surface conflicts with tracked or staged content, a conflicting root entry or ineffective exclusions. Never silently repurpose tracked content, alter previous commits or treat another ignored path as temporary.
- Integrate with Files and direct agent reads. Separate the temporary inventory from ordinary notes, CSV records, tasks, views and search indexing. Keep ordinary edits and deletes from bypassing the boundary. Refresh on disk changes without reading every file into memory. Support paged enumeration, identity checks and retry. A replacement at the same path must be distinguishable from the previous input.
- Keep per-input processing state local across interruptions. Audit assignment files, completion trailers, automatic context and transcripts for accidental inventories, paths, hashes or payloads. Normal conversation text still travels in Git. Avoid automatically including source lists in replies.
- With disposable workspaces, verify 300 inputs present before startup and added while running, an empty directory, nested namesakes, conflicting exclusions, restarts, moves across the boundary and a fresh clone. Inspect all commits and their messages. Confirm unrelated files still enter history. Check the browser label, search, task lists and agent enumeration with simulated responses.
- Update workspace, search and knowledge guides, agent tools and skills, storage model, architecture decisions, design and backup instructions. Regenerate affected LikeC4 diagrams with af-architecture. Leave direct image limits, keeping selections and permanent deletion to the linked tasks. No separate browser uploader or external folder mount.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
