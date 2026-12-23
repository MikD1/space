---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-24
---
# Show all .space entries and preview workspace files in tabs

## Summary

Let the workspace owner inspect every file and folder under `.space` when they choose **Show .space folder**. They should be able to see what Space stores, including settings, conversations and temporary work, without leaving the app.

Open text files anywhere in the workspace in a read-only tab. For example, someone can inspect a CSV export, a JSON file or the source of a custom view. Show the name, type and size of binary files.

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

Extend the [file browser](../docs/product/workspace.md#file-browser) and [tabs](../docs/product/workspace.md#tabs-and-navigation). Verify these cases in a disposable workspace.

1. Both visibility controls reveal the complete `.space` tree, including empty folders, `settings.json`, `tabs.json`, `chats/`, `assignments/`, `pending/`, `skills/`, `views/` and user materials. Preserve filesystem safety checks. Hiding the folder leaves open tabs intact.
2. Open files in the current tab or a new tab. Show UTF-8 text regardless of extension, including extensionless files, HTML, CSS and JavaScript. Display literal text with a monospaced font, line numbers, selection and copy. Never execute previewed code. Bound large previews and label truncated, binary or unreadable content clearly.
3. Refresh previews when Space or an external editor changes a file. Handle a disappearing checkpoint gracefully. Opening `tabs.json` must not trigger a write loop. Skip temporary recovery files on restart. Browsing creates no history entries.
4. Enforce service record protections on the server and in menus, keyboard actions and drag and drop. Verify that opening a protected preview cannot expose it through agent context, tools, scripts or view APIs. Keep separate chat search working.

Update the workspace guide and technical design. [Revision comparisons](sbgw-review-and-compare-revisions-beyond.md) and [PDF rendering](d7mj-evaluate-ways-to-open-pdf-sources.md) are separate tasks.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
