---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Review and compare revisions beyond Markdown

## Summary

Let someone compare a previous copy of a text attachment or custom view script with the current file. Change history shows previous and saved text, but only Markdown has Compare with current. Binary entries show a byte count, which can hide a change between files of the same size.

## Decisions

- Keep inspection read-only so reviewing a script cannot run it.
- Identify the file across moves so a replacement at the old name cannot be mistaken for the original.
- Distinguish text comparisons from binary review so users can tell what was actually checked.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Check [Change history](../docs/product/history.md#inspect-a-change) against the [version controls](../client/history.tsx) and [stored versions](../server/history.ts). Support comparison for other readable text and determine how to inspect a complete older binary revision safely. Test UTF-8 notes, plain text, view code, equal-size binary replacements, a deleted or moved file and an unavailable revision. Keep active files and undo state intact. Update the history guide and technical design with supported types and limits. Opening a current PDF ([d7mj](d7mj-evaluate-ways-to-open-pdf-sources.md)) and restoring a whole workspace ([c2a3](c2a3-explore-restoring-a-whole-workspace.md)) are separate.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
