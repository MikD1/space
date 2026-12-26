---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-26
---
# Save public web images as local note attachments

## Summary

Ask Codex to create a film note from public sources and save its original poster in the workspace. The note should display the local image even when the source goes offline. Include the source link so the user can check it later.

Space can search the web and save image bytes it already has. It cannot retrieve a poster from its URL. Keep commands offline and preserve history and undo for the note and its attachment.

## Decisions

<!-- After brainstorming: 3–7 bullets, what was chosen and why. Plain language, no code. -->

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

In a disposable workspace, a simulated turn received “Invalid arguments for upload” for a URL and “Unknown action” for downloadImage. A base64 PNG saved under .space/attachments and decoded in Chromium from a nested note. The remote image in the same note produced no image element. The command sandbox had only loopback and mounted the workspace read-only. The five offline media and native CLI tests passed. No account or real image host was used.
