---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2027-01-01
---
# Unify file operations across Space, views and agents

## Summary

Use one file contract in Space, the agent API and the view SDK. Let Codex process scans or photos with offline scripts and keep selected results with history and Undo. Allow views to work with ordinary files while Space controls changes and protects private storage.

## Decisions

- Use one contract for ordinary files across the application, agent and views. No backward compatibility.
- Allow views to read ordinary files on open. Each write requires a user action or a specific agent invocation.
- Keep script output private until the main agent selects it. Verify inputs and the destination when saving.
- Distinguish creation from replacement. Protect other edits and keep changes undoable.
- Leave Files controls unchanged. Keep cleanup separate from saving.

## Outcome

Space, Codex and views use [the same file operations](../docs/architecture/design.md#one-file-contract). Views can read ordinary files as soon as they open. Each write requires a user action or an exact agent invocation. The Files controls are unchanged. The SDK and agent tools expose a single contract without compatibility aliases or migration.

An offline script can [assemble a PDF](../docs/product/knowledge.md#combine-scans-into-a-pdf) in private storage. The main agent saves the selected result with input and destination checks. Undo and Redo work after temporary files disappear. Cleanup remains separate and permanent.

Inline text and note images are bounded at 32 MiB. Large files support byte ranges and streamed saves. Moves, link repairs and ordinary deletions must fit the 256 MiB Undo limit.

The [product guides](../docs/product/workspace.md#create-or-replace-a-file) and [technical design](../docs/architecture/design.md#one-file-contract) describe the behavior and implementation. The [acceptance checks](#acceptance-checks) live with this task.

Independent review findings were fixed. `bk check && npm test && npm run build` passed with 500 tests and no skips. LikeC4 validated and regenerated the diagrams. Checks used disposable workspaces and simulated agents. No authenticated model calls, deployment or follow-up tasks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Implement [file operations](../docs/product/workspace.md#create-or-replace-a-file) across the core, agent tools and view SDK using [one file contract](../docs/architecture/design.md#one-file-contract). Cover [script results](../docs/architecture/design.md#saving-a-whole-file), ordinary files in views, recovery, isolation, guidance and documentation. No migration, edits to personal data, deployment or live model calls.

### Acceptance checks

Use disposable workspaces and simulated agents. Report live checks separately.

- Copy identical bytes from an ordinary path, Incoming and scratch. Include an unfamiliar extension, a multi-page inventory, a large source and a substituted file. Check saved bytes, history, Undo and Redo after temporary data is gone.
- Build a PDF from two scans, then use it as an input to its own replacement. Change a scan or the destination mid-run. Exercise Stop, lost replies, different output on retry, partial success, cleanup refusal and recovery across restart.
- Read a personal skill and an attachment as Codex. Reject the same general reads by a view. Reject invalid Markdown and verify a neighboring note can move.
- Read a PDF from a restored view. Move a photo through Files, a view and Codex. Check Markdown and CSV links, refresh, attribution and one Undo. Exercise confirmation, stale actions, protected paths, filesystem links, delegated writes and attempts to reuse a different run's scratch.
- Verify that action discovery, editors, the [SDK](../sdk/README.md), built-in views, recipes, examples, fixtures, sample data, tests, error messages, context tracing and [installed instructions](../guidance/instructions.md) use the same schemas and names. Keep the software and documentation free of compatibility aliases, migrations and transition instructions.
- Check the README, product guides, [agent skills](../docs/product/skills.md), [tools](../docs/architecture/tools.md), architecture, data model, decisions and operations. Generate architecture diagrams from LikeC4.
- Run `bk check && npm test && npm run build` from the repository root.

## Plan

- [x] Define the file contract, access rules, listing, reads and writes.
- [x] Integrate the Store and history for streamed changes and recovery.
- [x] Connect agent tools, scratch publication and cleanup.
- [x] Wire editor, browser, view SDK and user actions.
- [x] Exercise the contract across fixtures and end-to-end scenarios.
- [x] Align product, architecture, operations and generated diagrams.
- [x] Run project checks and independent review, resolve findings.
- [x] Consolidate the file requirements into the existing guides and design. Keep the acceptance checks in this task.
- [x] Check links, run project checks and review the documentation.

## Log

- Deliver the shared contract and its callers in a single branch so no intermediate interface needs to ship.
- Bind the operation to the scratch digest and the set of unique dependencies. A rebuilt result may have a different temporary name or input order. Reusing an ID for different bytes fails.
- Require recovery before moving or deleting a file. The 256 MiB Undo limit applies to both actions. Whole-file saves support larger blobs. A move without that check could leave an unrecoverable history entry.
- Use targeted patches for prose changes in the portable workspace and pinned discussion checks. A whole-file substitution would preserve the entire later edit on Undo instead of isolating the requested paragraph.
- Require the same revision and file kind in the deletion snapshot and at commit. Independent review identified a race with external replacement. Regression tests substitute both a file and a folder.
- Bound inline text and note image reads at 32 MiB to avoid allocating unbounded memory in a restored view or editor. Explicit byte ranges remain available. Link repairs check that both versions fit the Git read limit.
- Report unreadable paths in inventories and link errors without leaking the host root. Use the same versioned reader for document extraction in private scratch.
- Keep file behavior in the feature guides and the contract in the technical design. The existing [PDF workflow](../docs/architecture/c4/README.md#how-a-script-saves-a-pdf) and [data model](../docs/architecture/data-model.md) cover the diagrams. Maintaining separate drafts would let the same rules drift.
