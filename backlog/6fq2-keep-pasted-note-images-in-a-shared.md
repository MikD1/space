---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-26
---
# Keep pasted note images in a shared hidden folder

## Summary

Keep the file tree tidy when someone pastes a screenshot or drops a new image into a note. Save these images together inside the hidden workspace folder and link to them with ordinary relative Markdown paths. Check how a large collection affects browsing and scanning.

## Decisions

- Use the existing **Show .space folder** setting to reach the original images.
- Reuse files dragged from **Files** in place. Leave existing notes and images alone.
- Keep original bytes and Git history. Removing a link leaves the image available for other notes.
- Leave out attachment browsing, export, automatic cleanup and migration.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

<!-- Design, acceptance criteria, edge cases, docs impact, out of scope, links to mockups. -->

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
