---
status: todo
priority: p2
created: 2026-12-24
---
# Separate chat activity from Codex replies

## Summary

Keep the answer easy to find in the narrow Chat panel. Today a progress update can run straight into the answer, even joining two sentences without a space. Someone asking for a travel guide should see the link and the limitations of the result together, with earlier updates available on demand.

## Decisions

- While Codex works, show its status and up to three lines of the latest update. Expand for the full messages.
- Fold updates into one row as the answer starts. Direct replies need no extra heading or empty row.
- Keep questions, approvals, answers and change cards visible. Preserve the order of exchanges.
- Show unclassified messages in full so missing labels cannot hide answers. Leave older conversations readable.
- Limit the change to side Chat. Keep one-off answers in Search Space as they are.

## Outcome

<!-- Fill after review. -->

---

# Agent notes

## Spec

Implement the [agreed behavior](btm3-separate-chat-activity-from-codex/product.md) and [interactive example](btm3-separate-chat-activity-from-codex/mockup.html). Use existing question controls. Example wordings and choices in the sketch are illustrative.

Preserve public agent message boundaries and optional phases from [App Server](https://learn.chatgpt.com/docs/app-server). Use Space message IDs, reconcile completed items without duplicating text, and keep partial answers visible. Carry the ordered messages through checkpoints, pauses, failures, retries and Markdown transcripts. Keep older messages, one-off requests and search links working. Keep private reasoning and raw tool exchanges out of activity.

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

Test streaming, completion, missing phases, interruption, recovery, pending input, narrow layouts, disclosure controls, search and links with disposable workspaces and simulated responses. Update the Codex product guide and architecture data model and design. No new access, live model calls or data migration.

## Plan

## Log
