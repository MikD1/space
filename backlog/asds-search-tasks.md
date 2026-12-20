---
status: done  # todo | done | dropped
priority: p1  # p1 (high) | p2 | p3 (low)
created: 2026-12-21
---
# Find notes and messages and manage daily tasks

## Summary

Find a passage as you type or open a list of tasks for today. Postpone or complete a task from any view and see the same line change in its note. Save a filtered list and reopen it against current files, even when Codex is unavailable.

## Decisions

- Rebuild the search index from files on startup. Show incomplete coverage while the scan runs.
- Each task belongs to one Markdown line. The user's local calendar determines today and tomorrow.
- Keep chat matches separate from notes. Typing in search stays local.

## Outcome

Local search, keyboard commands and daily tasks run against a worker-owned in-memory index. Saved lists store relative filters. The browser shows partial results and skipped files. Conversation fixtures exercise message IDs and excerpts. Opening a live conversation and sending an explicit request belong to tqap. On 5,000 synthetic files the complete index took 2.37 seconds and the process peaked at 303 MiB.

---

# Agent notes

## Spec

**Prerequisites** — [9u5f](9u5f-notes.md) integrated. Reuse its Markdown ranges, revision checks, tab navigation and history. Expose search, tasks, filters and saved views in the shared action catalog. Define the searchable transcript and message reference contract here. Use fixture transcripts until [tqap](tqap-codex.md) adds live conversations.

**Delivery**

- Implement the [worker-owned SQLite index](../docs/architecture/design.md#building-and-updating-the-index). Observe before scanning, process small batches and serve interactive requests concurrently. Apply revision-checked updates to text, headings, links, tasks and message records together. Reconcile replacements, moves, deletions, missed events, Git checkouts and stale scan results. Recover index failures from files.
- Follow the [folder rules](../docs/architecture/design.md#folder-visibility-and-search) and [coverage contract](../docs/architecture/design.md#search-results-and-coverage). Provide bounded pages, deduplicated excerpts, stable source references, progress, skipped paths and retry. Refresh active searches and task lists automatically. Never use partial link data as proof that no references exist.
- Build the [search and command overlay](../docs/product/README.md#search-and-command-overlay) with keyboard navigation, shortcuts, filters and grouped results. Rank titles first, discard superseded queries and highlight original passages. Route commands through the shared catalog including Files visibility, Tasks and history. Provide the handoff for explicit Ask Codex and navigation to a specific message, completed in tqap.
- Implement [task parsing and mutations](../docs/architecture/design.md#tasks-in-markdown) in both reading mode and [Tasks](../docs/product/README.md#built-in-tasks-view). Validate source revision and position, patch just the checkbox or valid final date suffix, and handle missing headings, duplicate text, invalid dates and fenced examples. Support all source, date and status filters, grouping by note, date or heading, source jumps and Back.
- Implement [saved task variants](../docs/product/README.md#saving-a-view) in portable `*.view.md` files. Support independent filters, reset, return to built-in, rename or move repairs, confirmed deletion and undo. Recompute relative dates on open, local midnight and reconnect using the browser's time zone.

**Acceptance**

1. Automate the [search checks](../docs/architecture/design.md#checks-for-the-space-implementation), including short substrings, Cyrillic е/ё in both directions, partial results, unreadable files, reload during scanning and parity after rebuild. A move into and out of `.space` removes and restores a note and its tasks once, regardless of folder visibility.
2. Run the [daily tasks example](../docs/product/mockup.html) end to end. Test Moscow midnight over New Year with a UTC VM, all groups and filters, saved Today, source highlighting and restored scroll. Undo a checkbox while preserving a later date change.
3. Drop the reply after a committed reschedule. Retry with the same operation ID and verify one day, one change, one undo. Reject ambiguous stale targets. Show an updated saved list after adding a note offline.
4. Measure startup, peak memory and query latency on thousands of synthetic notes and conversations during bulk changes. Record the workload and results for release comparison.

## Plan

- [x] Build the worker, incremental updates, scan reconciliation and coverage reporting.
- [x] Implement the overlay, action discovery, result highlighting and transcript fixture contract.
- [x] Complete task actions, calendar handling, grouping, filters and source navigation.
- [x] Add saved task variants and integrate their references with file moves, tabs and undo.
- [x] Automate the acceptance cases and record reproducible measurements.
- [x] Document the actual index schema and behavior, update operations, run checks, review and record the Outcome.

## Log

The [search design](../docs/architecture/design.md#search-at-the-expected-scale) starts with normalized substring matching. Use measurements to justify any change. Meaning-based retrieval belongs to the Codex task.

- Keep relative date filters and browser calendar information separate. The VM resolves an instant in the browser zone. An index query compares literal dates, so no task file changes at midnight.
- The standalone transcript codec stores a stable ID on each quoted message. Message bodies cannot inject extra records. Search exposes revision, conversation and message IDs for the Chat handoff.
- The overlay invokes acknowledged catalog commands for task lists, history, panels and folder visibility. Only an explicit Ask action hands off to the later Codex integration.

- The browser suite exercised a delayed response, rapid query changes, Cyrillic matching and original text selection. Reloaded during indexing of 1,600 notes, retried an initially invalid UTF-8 source and observed the live result.
- Task tests cover a lost HTTP reply after rescheduling, a UTC instant just after Moscow midnight, a second midnight across New Year, stored Today, grouping, exact scroll restoration and offline additions.
- Measured with `node test/bench.ts` on this 8 CPU Linux arm64 VM (7.7 GiB RAM), Node 26.13.0. Disposable 7,139,680-byte workload with 3,000 notes, 18,000 tasks and 2,000 transcripts (12,000 messages). HTTP listening at 384 ms, ready at 2,372 ms, 1,000 replacements searchable in 729 ms. Process RSS 123 MiB initially and 303 MiB peak, excluding Git subprocesses. HTTP p50 / p95 / max in ms for 20-item pages during scan 5.6 / 8.8 / 141 (68 requests), idle 6 / 7 / 7.8 (30), during replacement 9.2 / 11.3 / 14.5 (20). Retain SQLite substring scans for this workload.
- Independent review found six issues. Fixed private query leakage into window state, hidden source matches, incomplete reference scans, date dialogs surviving source replacement, out-of-range pagination and wrong-task undo. Added targeted regression tests in each case.
- bk check, npm test (67 passing), npm run build and LikeC4 validation and export passed. Verified scan interruption, a bulk Git checkout, retry, worker rebuild, stale revisions, live updates and a 390 px window. The benchmark excludes other processes and the host port forward.
