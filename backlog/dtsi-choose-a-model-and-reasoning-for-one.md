---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-25
---
# Choose a model and reasoning for one conversation

## Summary

Choose a model and reasoning effort for a specific conversation without changing other chats or one-off requests. The [button below the message field](u76m-choose-default-codex-models-and/preview.png) shows both values before sending.

## Decisions

- Use one button to open both selectors and leave room for pinning a note and sending a message.
- New and existing conversations follow the latest Chat defaults until you make a choice in the conversation.
- Changing either value saves both with that conversation. Reopening it from history restores them.
- **Use Chat defaults** clears the choice and follows future changes to the general settings.
- The next message and **Retry** use the current selection. Changes leave work in progress alone.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Depends on [u76m](u76m-choose-default-codex-models-and.md) for workspace defaults, the catalog, validation and passing the pair to Codex. Implement [Chat](u76m-choose-default-codex-models-and/product.md#chat) and [retry behavior](u76m-choose-default-codex-models-and/product.md#send-and-retry) using **One button** in the [sketch](u76m-choose-default-codex-models-and/mockup.html). The two-selector variant is for comparison only. Keep the overlay unchanged.

```mermaid
flowchart LR
  Draft[New chat draft] -->|First send| Header[Conversation header]
  Picker[Model and reasoning button] --> Draft
  Picker -->|Change or reset| Header
  Header -->|Saved choice| Attempt[New attempt]
  Header -->|No choice| Defaults[Current Chat defaults]
  Defaults --> Attempt
```

### Behavior and data

1. In the [composer](../client/chat.tsx), display the effective model and effort together, such as **GPT-6.3-Astra · Medium**. Open a pop-up with **Model**, **Reasoning** and **Use Chat defaults**. Make the source of the selection clear. Reuse the catalog and model-specific effort rules from Settings. Handle long names and the narrowest Chat panel. Preserve focus, text, mentions, quotations, pinning and Send. Escape closes the picker first.
2. Keep the optional pair in the per-conversation draft until its first accepted send. Selecting a model alone creates no transcript. Save the choice with that first message. For an existing conversation, persist changes and resets even without another message. Use optional `codex: {model, effort}` in the [transcript header](../shared/search.ts) alongside the pin. Reset removes the field. Read older chats without migration. Keep the metadata out of searchable text, conversation previews and the prompt.
3. If the field is absent, use current Chat defaults every time, including after resetting. If present, keep both values fixed even if the defaults later change. Resolve once per attempt on the service. When a saved choice disappears, preserve the draft and history and offer a replacement or reset. **Retry** uses the latest effective pair for the original conversation, regardless of which chat is visible. Preserve request identity, completed edits and the running attempt.
4. Follow existing conversation persistence and [tool boundaries](../docs/architecture/tools.md). Expose the corresponding validated Space actions for the originating conversation, including reset. Prevent a one-off or delegated request from changing an unrelated chat. Keep metadata intact across transcript appends, a pin change, reference repair and restart. Preserve external edits and handle stale windows.

### Verification and guides

In a disposable workspace with simulated Codex responses, change the Chat default from **Medium** to **High**. Verify an old conversation follows it and a conversation with its own selection stays fixed. Reopen from history and a message link, reset, change the default again and check the next actual protocol request. Cover a new draft, multiple chats, an interrupted retry after a settings change, duplicate sends, inaccessible models, tool permissions and keyboard use at narrow widths. Confirm Search Space always uses its own pair. Run project checks and independent review. An authenticated model call requires permission.

Update the [Chat guide](../docs/product/codex.md), [design](../docs/architecture/design.md), [data model](../docs/architecture/data-model.md), [agent tools](../docs/architecture/tools.md) and any affected [skill guidance](../docs/product/skills.md).

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
