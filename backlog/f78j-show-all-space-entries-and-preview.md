---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-24
---
# Show protected .space records to the workspace owner

## Summary

Let the workspace owner inspect every file and folder under `.space` when they choose **Show .space folder**. They should be able to see what Space stores, including settings, conversations and temporary work, without leaving the app.

Reuse [read-only file previews](tq8g-read-text-files-and-images-in-existing.md) for newly visible records. Keep the existing visibility rules for ordinary workspace files and attachments.

## Decisions

- Keep `.space` hidden by default and `.git` always hidden. Showing the folder leaves note search and task lists unchanged.
- Preserve Markdown editing for notes, instructions and skills. Saved views keep their interactive behavior. Show chat transcripts as read-only Markdown.
- Protect service files and folders from editing, renaming, moving and deletion in Files. Keep the existing controls for ordinary user files.
- Keep previews private to the owner. Showing a file grants no additional access to Codex, analysis scripts or custom views.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Depends on [tq8g](tq8g-read-text-files-and-images-in-existing.md) for general text, image and binary previews. Extend the [file browser](../docs/product/workspace.md#file-browser) and [tabs](../docs/product/workspace.md#tabs-and-navigation) to cover protected records. Verify these cases in a disposable workspace.

1. Both visibility controls reveal the complete `.space` tree, including empty folders, `settings.json`, `tabs.json`, `chats/`, `assignments/`, `pending/`, `skills/`, `views/` and user materials. Preserve filesystem safety checks. Hiding the folder leaves open tabs intact.
2. Apply the same text display, limits and binary file details to protected records through an owner-only read path. Display chat transcripts as read-only Markdown. Keep existing edit and view behavior for permitted files.
3. Refresh previews when Space or an external editor changes a file. Handle a disappearing checkpoint gracefully. Opening `tabs.json` must not trigger a write loop. Skip temporary recovery files on restart. Browsing creates no history entries.
4. Enforce service record protections on the server and in menus, keyboard actions and drag and drop. Verify that opening a protected preview cannot expose it through agent context, tools, scripts or view APIs. Keep separate chat search working.

Update the workspace guide and technical design. [Revision comparisons](sbgw-review-and-compare-revisions-beyond.md) and [PDF rendering](w6iq-read-pdfs-and-follow-page-links-in-space.md) are separate tasks.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
