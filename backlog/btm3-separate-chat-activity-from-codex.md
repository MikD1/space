---
status: done
priority: p2
created: 2026-12-24
---
# Separate chat activity from Codex replies

## Summary

Keep the answer easy to find in the narrow Chat panel. Someone asking for a travel guide should see the link and the limitations of the result together, with earlier updates available on demand.

## Decisions

- While Codex works, show its status and up to three lines of the latest update. Expand for the full messages.
- Fold updates into one row as the answer starts. Direct replies need no extra heading or empty row.
- Keep questions, approvals, answers and change cards visible. Preserve the order of exchanges.
- Show unclassified messages in full so missing labels cannot hide answers.
- Limit the change to the Chat panel. Keep one-off answers in Search Space as they are.

## Outcome

[Chat](../docs/product/codex.md#follow-a-reply) shows a compact live preview and folds progress updates when an answer starts. Each update has its own searchable text and stable link. Questions and change cards stay visible. Search Space keeps its one-off reply.

Space asks Codex to include links and important limitations in the answer. Only explicit progress comments fold. [Transcript metadata](../docs/architecture/data-model.md) separates updates across a confirmation or retry.

All 174 tests passed with no skips. The build, backlog and LikeC4 checks passed. Independent review confirmed all four fixes. Chromium checks used disposable workspaces and simulated replies. No authenticated model call was made. No follow-up tasks were needed.

---

# Agent notes

## Spec

Implement the [agreed behavior](btm3-separate-chat-activity-from-codex/product.md) and [interactive example](btm3-separate-chat-activity-from-codex/mockup.html). Use existing question controls. Example wordings and choices in the sketch are illustrative.

Preserve public agent message boundaries and optional phases from [App Server](https://learn.chatgpt.com/docs/app-server). Use Space message IDs, reconcile completed items without duplicating text, and keep partial answers visible. Carry the ordered messages through checkpoints, pauses, failures, retries and Markdown transcripts. Preserve one-off requests and search links. Keep private reasoning and raw tool exchanges out of activity.

```mermaid
flowchart LR
  Codex[Codex agent messages] --> Assignment[Assignment stream]
  Assignment --> Pending[Local checkpoint]
  Assignment --> Chat[Chat panel]
  Assignment --> Transcript[Markdown messages]
  Transcript --> Chat
  Transcript --> Search[Search and message links]
  Search --> Chat
```

Test streaming, completion, missing phases, interruption, recovery, pending input, narrow layouts, disclosure controls, search and links with disposable workspaces and simulated responses. Update the product and architecture guides. Keep the existing access rules.

## Plan

- [x] Keep message boundaries and phases through live updates and transcript recovery.
- [x] Build compact Chat activity, answer display and navigation.
- [x] Verify protocol and browser scenarios with disposable data and update the guides.
- [x] Run project checks, review independently and resolve findings.

## Log

- The simulated App Server reproduced five messages running into one string and a draft surviving a correction. Use the completed item as the source for that message. Keep provider IDs inside the attempt and assign a Space ID to the first text so a copied link survives publication.
- Only a confirmed progress update can fold. Missing phases can make a conversation longer, but a user never has to guess which hidden row contains an answer. The Chat prompt asks Codex to include links and important limitations in the answer.
- The browser checks use disposable workspaces. In a separate Chromium run, opened the guide from the completed answer after streaming three updates through the isolated CLI fixture.
- Review reproduced a gap between the last live update and the saved transcript. Retain the displayed text until the saved messages arrive, and keep each assignment's controls mounted when new messages appear so expanded edits and input focus survive.
- Treat approval decisions and retries as activity boundaries without recording approval details. A delayed completion can correct an unchanged draft by message ID after a pause. This may cost one more transcript commit and avoids replacing a concurrent edit.
