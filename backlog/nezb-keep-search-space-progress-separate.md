---
status: todo
priority: p3
created: 2026-12-26
---
# Keep Search Space progress separate from the final reply

## Summary

A progress update can run into the first character of a one-off answer in Search Space. A leading Markdown bullet then becomes part of the preceding sentence. Keep the final answer readable and its source links usable.

---

# Agent notes

## Spec

Reproduce the [instruction trial](wedr-shorten-space-core-instructions-and/verification.md) with an offline driver. Send a commentary item ending in a period, followed by a final answer starting with two Markdown list items and a chat citation. Check progress while running, list rendering after completion and navigation to the cited message. Preserve one-off behavior and completed image links.

## Log

- The one-off branch of [Assignments](../server/assignments.ts) concatenates the text of distinct response items with an empty separator. The live overlay showed the first bullet immediately after the period and parsed only the second bullet as a list.
