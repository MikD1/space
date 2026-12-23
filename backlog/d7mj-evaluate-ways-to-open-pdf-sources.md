---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Evaluate ways to open PDF sources

## Summary

Explore how a reader can check the original document behind a citation. Compare previewing a PDF, opening a page in Space and handing the file to an external application.

## Decisions

- Respect the distinction between the browser and the VM that stores the document.
- Use the original file and a page number when available to make citations checkable.
- Keep document access useful without a connected agent.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Trace a PDF from Files, a note and a chat citation. Check moves, missing files, bad page numbers and untrusted or oversized documents against the [attachment rules](../docs/product/notes.md#attachments-and-images). Record a preferred entry point, access constraints and expected product and operations changes. Text recognition is separate.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
