---
status: dropped  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Explore a health history timeline

## Summary

Find a lab result or discharge summary by date and return to the original document. Explore a timeline built from local files and linked notes.

## Decisions

- Keep the original file beside its summary so extracted details can be checked.
- Make uncertain dates and missing sources apparent to the reader.
- Use fictional records to keep personal information out of examples.

## Outcome

Dropped as a standalone feature because the timeline is a use case for custom views and [opening PDF sources](d7mj-evaluate-ways-to-open-pdf-sources.md).

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Sketch a timeline with repeated dates, entries spanning several years and a retained PDF. Check how far [custom views](../docs/product/views.md) and existing attachments go. Identify which source-opening options from [d7mj](d7mj-evaluate-ways-to-open-pdf-sources.md) would help. Record remaining gaps, privacy needs and a sample workflow. No real records or medical interpretation.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
