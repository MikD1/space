---
status: done  # todo | done | dropped
priority: p1  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Keep operation history and completed assignments in Git

## Summary

Keep the workspace easy to browse as edits and conversations accumulate. Store past actions and completed Codex work in the existing Git history. Use JSON files for current service state and Markdown for human-readable documents. Provide a clean local workspace for testing.

## Decisions

- Keep notes, transcripts, instructions and skills in Markdown. Keep the existing saved views and their code.
- Record an action with its Git commit. Keep one working file per unfinished assignment.
- Keep interrupted assignments available for recovery and explicit retry.
- Share folder icons with the workspace. Restore tabs only on this copy so browsing never creates commits.
- Use a single storage format and verify it on a fresh workspace.

## Outcome

Git commits carry operation history and completed requests. Only unfinished assignments need working files. The [workspace guide](../docs/product/workspace.md#inside-the-workspace-folder) explains which files travel with a clone and why tabs stay local. The clean test workspace opens with three linked notes, a saved task view and two tabs.

All 168 tests and the build passed. Independent review verified recovery around Git publication and the original undo target after a copied commit message. Model tests used local substitutes.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Store a versioned JSON change in a dedicated Git commit trailer, including moves, empty directories, undo groups and operation identity. Retain normal external changes. Keep history and retry after restart or full clone. Commit a minimal completed assignment with its final transcript or one-off publication and remove its working file atomically. Keep private prompts and local checkpoints out of Git for one-off work. Handle interruption during publication.

Use `.space/settings.json` in Git, with `tabs.json` and `pending/*.json` local. Keep `assignments/<id>.json` only for unfinished requests. Preserve access controls and normal note and task exclusions. Test local recovery, interruption, replay, clone and protected paths with deterministic fixtures. Update product, architecture and operations. Initialize the authorized test workspace with sample notes.

## Plan

- [x] Store and read action metadata in Git with recoverable writes.
- [x] Retain only unfinished assignment JSON files and rebuild completed work from Git.
- [x] Align the remaining paths, visibility, clone behavior and tests.
- [x] Document storage and recovery, regenerate affected diagrams and run project checks.
- [x] Get an independent review, resolve findings and verify a clean test workspace.

## Log

- Keep settings and tabs separate. Their Git policies and lifetimes differ. Combining them would require filtering the file on every commit and reconstructing local state on checkout, to save one file.
- Write the operation and optional completion into one `Space-Change` trailer. Keep a short subject for `git log --oneline`. The full log includes paths and operation metadata, so preserving the entire history matters.
- Rebuild visible changes from first parents and collect completions from all reachable commits. A merged branch contributes one combined external change. Its completed request IDs still prevent duplicate sends.
- Validate a completion against the corresponding assignment deletion. Cover interruptions on both sides of branch publication, local checkpoint cleanup and cloned one-off requests.
- Regenerated four LikeC4 views. Verified the sample note links, its saved task filters and restored tabs in a disposable Chromium profile.
- Independent review reproduced an external commit reusing an existing action message. Treat duplicate operation and change IDs as external edits. Tests verify the original undo target after restart.
- Journal the first local one-off checkpoint with its assignment. A rejected or rolled-back send must leave no private prompt behind and a published request must retain its retry context.
- Checked history on a disposable repository with 3,100 synthetic saves. All operation IDs resolved in order and sampled file versions matched across page boundaries.
- Verified a clean test service in Chromium. The workspace contains a tracked folder icon setting, local tabs, an empty recovery directory and the sample documents. No pending prompts or additional history files.
- `bk check && npm test && npm run build` passed. No tests were skipped. The production bundler reported chunk size and lucide-react directive warnings. The authenticated Codex check was not run.
