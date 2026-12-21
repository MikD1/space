---
status: done  # todo | done | dropped
priority: p1  # p1 (high) | p2 | p3 (low)
created: 2026-12-21
---
# Connect Codex to conversations and background assignments

## Summary

Ask Codex to build a knowledge base, organize an inbox, record decisions or act on a selection. Return to the same conversation after closing the browser, see exactly what changed and undo any part of the work. Use the overlay for a one-off request without creating a conversation.

## Decisions

- Space starts Codex on demand under the user's account. The notebook stays usable while disconnected.
- Codex reads workspace materials and requests edits through Space. Only the user approves deletions.
- The service owns accepted work, conversations and evidence of each edit. A retry preserves completed work.

## Outcome

Connected Chat and one-off requests to an isolated local App Server with per-attempt MCP tools. Conversations, citations, pending input, committed effects and selective undo survive reconnection. Stop revokes tools and Retry checks receipts. The release includes local guidance, text extraction and an optional reversible install of editable instructions. Actual model access is a separate release check.

---

# Agent notes

## Spec

**Prerequisites** — [j6si](j6si-views.md) integrated. Use the existing action catalog, recovery records, search, shared UI and SDK. Deliver the actual integration with the installed CLI. Use deterministic substitutes at the external protocol boundary for repeatable tests.

**Delivery**

- Implement the [connection flow](../docs/architecture/design.md#connection-and-account) for Chat and Connect and ask. Disclose workspace and model access before connecting. Start App Server over stdio on demand, initialize, check the account and manage temporary threads, streamed turns, progress, completion and interruption. Handle absent CLI, unavailable isolation, expired login, limits and network failure. Keep credentials outside files and browser responses. Never silently change billing mode.
- Enforce [OS-level isolation](../docs/architecture/design.md#agent-file-access) for Codex and descendants. Keep workspace reads scoped, Git, pending records and secrets protected, and writable scratch outside the workspace. Prevent direct changes. If confinement fails, keep local manual features usable and decline agent work.
- Supply [private MCP tools](../docs/architecture/design.md#messages-and-tools) scoped to each active attempt. Expose all data and window actions, including custom actions, patches, task operations and batches with per-operation results. Revalidate each item. Protect service records. Match every UI action to discovery and execution tests. Bind commands to the original window and state, require acknowledgment and avoid replay or focus theft. Never give the model confirmation authority.
- Build [side chat and overlay](../docs/product/README.md#working-with-codex). Capture context at send time, including timezone, filters, removable quotations and disambiguated mentions. Keep pinned destinations, per-conversation drafts and scroll, live status and pending prompts. Preserve the active editor while opening requested material. Show brief one-off answers above local results.
- Persist [conversation history](../docs/product/README.md#chat-history) and [turn boundaries](../docs/architecture/design.md#chat-history-and-credentials) with stable message IDs and recoverable partial output. Implement searchable transcripts, highlight and navigate matching messages, return to Results, save message links and resume from Markdown. Preserve quotes through moves and repair verified citations and pinned paths. Keep overlay exchanges and exports outside Chats.
- Implement [background work](../docs/architecture/design.md#background-assignments) across browser closure, multiple conversations and service interruption. Store assignment IDs, attempts and pending input. Revoke stale authority before Stop. Reconcile completed operations on Retry. Derive [cards and notifications](../docs/product/README.md#how-codex-works-with-notes) from committed effects, with exact changes for unsolicited edits and common undo state across Chat and history.
- Ship customizable workspace instructions and skills for [knowledge building](../docs/product/README.md#building-a-personal-knowledge-base), inbox processing, [retrieval](../docs/architecture/design.md#how-codex-finds-relevant-material), citations, saving answers and view authoring. Enumerate whole-folder requests by revision, handle exports and original documents, report gaps and preserve inputs for review. Keep user rules subordinate to Space's write guarantees.

**Acceptance**

1. Exercise both entry points through streamed tools and a restart. Validate the installed CLI protocol locally. Test isolated subprocesses, concurrent attempt separation, rejected late requests and unavailable CLI or login. Verify that search typing, opening views and adding files never trigger an assignment.
2. Run [Inbox](../docs/product/mockup.html#changes) after clarification with the browser closed. Three moves and two independent edits produce five changes on one card. Undo one, undo the rest, reload and redo four. Interrupt a batch, stop at a pending deletion and retry after a lost reply. No late approval, duplicate change or resurrection of a manually undone edit is allowed.
3. Build linked notes from old notes, a ChatGPT export and a document. Interrupt and resume without duplicates. Revisit an omitted PDF detail and cite its page when available. Preserve source files, including on undo, and report unreadable ones.
4. Record decisions while browsing elsewhere. Search an old message, return to results, resume after a restart and undo a decision while retaining later prose. Distinguish a rejected option from the final decision and show uncertainty when evidence is missing.
5. Check overlay edits and pending input across reconnect without a transcript. Exercise the bookshelf and task overview through named actions and verify that read-only requests cause no changes.

## Plan

- [x] Implement local CLI discovery, account handling, process isolation and deterministic protocol tests.
- [x] Expose the complete catalog through private tools, including patches, batches and window actions.
- [x] Build Chat, one-off requests, send-time context, citations and searchable Markdown conversations.
- [x] Deliver durable assignment progress, input, cards, notifications, Stop, recovery and Retry.
- [x] Ship workspace guidance and run the knowledge base, inbox, decision and custom view workflows.
- [x] Verify offline degradation, tool parity and isolation. Document CLI requirements and separate live checks.
- [x] Update docs and diagrams, run project checks, review and record the Outcome.

## Log

The [design verification note](../docs/architecture/design.md#messages-and-tools) records schema inspection only. Track which checks ran with a real process, a protocol fixture or an authorized signed-in session.

- Pin the protocol to native CLI 0.177.1. Use a private, ephemeral runtime per attempt to avoid shared configuration and state. Mount file-based ChatGPT login read-only. Other credential backends and CLI upgrades need separate validation.
- Separate networked account handling from a second, networkless script process with read-only materials and private scratch. Expose one schema-discovering Space tool and one script tool. Each mutation has an attempt check and an assignment-scoped stable operation ID.
- Use one target per patch with exact context. Batch larger changes for independent receipts and cancellation. Read UTF-8 exports and PDF text by page locally. Image-only pages require other extraction tools.
- Keep installed defaults available without changing new workspaces. Install instructions copies missing files as a single reversible action. Local checkpoints coalesce streamed deltas for up to 120 ms. Git clones omit the local prompt for interrupted one-off requests.
- Independent review reproduced nine defects. Include Codex reversals in assignment receipts and Retry. Bind each answer to a fresh question ID. Preserve originally unresolved citations during move undo. Invalidate inventory cursors on revision changes. Match exact operations across attempts even if a temporary thread regenerates an ID. A changed payload still needs a fresh review of its base.
- Recheck navigation after reads and cancel commands on Stop, timeout or disconnect. Acknowledge a pin before applying it in the service, support unpin, and retain an assignment deletion token for the life of its attempt with paths and revisions rechecked. Manual previews still expire after ten minutes.
- After review, a transient chat metadata flag invalidated the first background open. Checking the durable target in the service removed that race. Final bk check, all 121 tests, TypeScript, bundle and LikeC4 passed. Real 0.177.1 signed-out, offline initialization, read-only ephemeral thread, discovery and both MCP tools passed. Protocol fixtures supplied streaming, account failures, interruption, two entry points, PDFs and restart. Deterministic service and browser tests cover every catalog operation and command, clarifications, attempt isolation, five Inbox changes, selective Undo and Redo 4. Message arrows traverse the current search page. Signed-in streaming and real tool calls remain unverified.
