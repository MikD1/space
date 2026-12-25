---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-25
---
# Distinguish chat, tab and history controls

## Summary

Give chat conversations, workspace history and tabs distinct controls. Keep the first tab aligned with Files so the divider looks continuous from the header to the bottom of the window.

See the [workspace preview](yfwr-simplify-the-toolbar-and-reveal-the/preview.png) and [tab edge](yfwr-simplify-the-toolbar-and-reveal-the/joint.png).

## Decisions

- Use the conversation title and chevron to open recent chats. Label the switcher Chat until a title is available.
- Use a square with a pencil to start a new conversation, including from the list. Keep the plain plus for tabs.
- Keep the magnifying glass as the single compact Search Space button. Search chats opens the same overlay with Chats selected.
- Open workspace Change history through the overlay only. Keep Note history on individual notes.
- Align the first tab with the docked Files divider. Keep the Files toggle available when the panel is hidden.

## Outcome

The [conversation title](../docs/product/codex.md#chat-history) opens recent chats. A square with a pencil starts a conversation. Search Space keeps its magnifying glass and provides the only workspace history entry point in the interface. Note history remains on each note.

The first tab shares the docked Files divider, including after resizing. A history request waits for any draft write started by opening the overlay. No follow-up tasks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Follow [the agreed layout](yfwr-simplify-the-toolbar-and-reveal-the/product.md#open-a-tab) and [interactive sketch](yfwr-simplify-the-toolbar-and-reveal-the/mockup.html). Independent of [tree navigation](yfwr-simplify-the-toolbar-and-reveal-the.md) and [what the tab plus opens](yd4u-open-the-start-page-in-a-new-tab.md).

- In [the chat header](../client/chat.tsx), replace the separate clock with a focusable title and chevron that open the existing conversation list. Keep the back arrow, recent conversations, drafts, indicators, search, new chat and hide controls working. The compose icon replaces the chat plus. Preserve long-title truncation, accessible names and conversation state. Test an untitled conversation, an existing one and the list with keyboard and touch.
- In [the tab toolbar](../client/main.tsx), remove the workspace history shortcut. Keep the icon-only Search Space button, shortcut hint, status indicator and Ctrl/Cmd+K. Keep **Change history** available in All and Commands. Preserve note-specific history, open history tabs, undo and the existing history command. Keep the chat toggle and its status when Chat is hidden.
- In [the layout](../client/style.css), remove the leading inset before the first tab when Files is docked. Share a single vertical line with the divider, with no doubled border. Preserve the resize target, other tabs, horizontal scrolling, close and reorder behavior. Test the first tab active and inactive, panel resize and reset, hidden and overlaid Files, no tabs and the narrow toolbar breakpoints.
- Update browser and release journeys to use the new entry points and still verify the original outcomes. Update the [quick start](../README.md) and [workspace](../docs/product/workspace.md), [history](../docs/product/history.md), [search](../docs/product/search.md) and [chat](../docs/product/codex.md) guides where affected. No changes to history data, search behavior, chat storage, operations or the historical prototype.

## Plan

- [x] Switch chats from the title, use the compose button and remove the history shortcut.
- [x] Align the first tab with the docked Files panel.
- [x] Update browser journeys and guides for the new controls.
- [x] Run project checks, review independently and resolve findings.

## Log

- Keep one focusable button for the title and the back arrow so keyboard focus survives a switch. Use the title as a tooltip and retain the Chat history accessible name.
- Draw the shared line from Files and remove the first tab’s left border only when docked. The resize target still straddles the line.
- Point view recovery to the overlay as well. This adds a step to reach the workspace timeline from a broken view.
- Review showed that opening the overlay can start a draft write. Wait for that write before inspecting the revision for Change history. Cancel the wait if the overlay has been dismissed. Keep the revision guard on every command.
- Independent review and browser recheck completed. `bk check && npm test && npm run build` passed with 283 tests in the combined branch. Checks used disposable workspaces and deterministic model substitutes. No authenticated model calls.
