---
status: done
priority: p2
created: 2026-12-25
---
# Choose default Codex models and reasoning in Settings

## Summary

Choose separate Codex models and reasoning levels for Chat and Search Space. Someone reviewing a project can use more reasoning in Chat while keeping one-off requests quick. Open [Settings](u76m-choose-default-codex-models-and/preview.png) from the gear beside the workspace name.

## Decisions

- Move **Show .space folder** into Settings and keep the search command. Folder visibility still belongs to the current window.
- Save both choices with the workspace so they follow a copy or clone. Until the first choice, each mode follows Codex defaults.
- Show the models offered by Codex and only the reasoning levels each supports. Start with the recommended level when switching models.
- Search Space always uses its own settings. Keep the overlay free of extra controls and ordinary searches local.
- Apply changes to the next request or **Retry**. Work in progress keeps its original choice.
- If a choice becomes unavailable, preserve the request and explain how to choose a replacement.

## Outcome

The [Settings gear](../docs/product/workspace.md#settings) now controls folder visibility and separate model and reasoning choices for Chat and Search Space. Each workspace choice is reversible. Refreshing the list checks available models. The [tools guide](../docs/architecture/tools.md#model-preferences) covers the new Space actions.

Search Space keeps an unaccepted draft while the user corrects a setting. The browser tab remembers the last accepted one-off ID so a failed request can be retried after reload. Only the ID goes into session storage.

All 268 tests, the build, backlog and LikeC4 checks passed. Independent review confirmed the fixes. Simulated requests in Chromium and WebKit verified distinct settings. The native CLI catalog was checked offline while signed out. No authenticated model request was made. The local service was restarted and its built assets and Settings controls were verified. No follow-up tasks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Implement [Settings](u76m-choose-default-codex-models-and/product.md#settings), [Search Space](u76m-choose-default-codex-models-and/product.md#search-space) and [send and retry](u76m-choose-default-codex-models-and/product.md#send-and-retry). Use the left panel of the [offline sketch](u76m-choose-default-codex-models-and/mockup.html). Apply the Chat default to all conversations at this stage. [dtsi](dtsi-choose-a-model-and-reasoning-for-one.md) adds individual choices. Other providers and changes to the reference prototype are outside scope.

```mermaid
flowchart LR
  Codex[Codex model list] --> Catalog[Visible models and supported efforts]
  Catalog --> Settings[Settings]
  Settings --> Defaults[Workspace defaults]
  Defaults --> Attempt[Resolve choice at send or retry]
  Catalog --> Attempt
  Attempt --> Driver[Codex thread and turn]
```

### Behavior and data

1. Replace the Files footer eye with an accessible **Settings** gear. Keep the existing visibility command and behavior, including open tabs and search exclusions. Support keyboard use, Escape, focus return and narrow windows. Connecting remains explicit. Show saved choices and a connection path when disconnected. Opening Settings or typing a search must never start model work.
2. Store optional `codex.chat` and `codex.overlay` pairs of `{model, effort}` in [workspace settings](../server/files.ts). Missing pairs follow current Codex defaults. Update one pair at a time through the service. Preserve icons, unrelated fields and subsequent changes across edits, folder moves, undo and redo. Handle concurrent windows or malformed data without overwriting newer choices. Use existing change history and undo for workspace edits.
3. On explicit connection, use the isolated [Codex App Server](https://learn.chatgpt.com/docs/app-server#models) and page through `model/list`. Expose only visible model identifiers, labels, recommended defaults and supported efforts. Use the catalog for both selectors. Never commit the catalog or expose account data. Check a saved choice against the current catalog. Handle empty lists, stale choices and access failures with a clear recovery path. Preserve the draft before acceptance and the retryable assignment after acceptance. Keep the other mode and local features usable.
4. Resolve the appropriate pair on the service for each new attempt, including **Connect and ask** and **Retry**. Pass the selected identifier in `thread/start.model` and effort in `turn/start.effort` through the [driver](../server/codex.ts). Keep selection outside the prompt and view context. Maintain isolation, provider checks and existing CLI configuration. Avoid re-resolving a running attempt or replaying a lost send. An explicit retry takes the latest selection while retaining completed operations. Keep overlay text out of chat history.
5. Follow [Space API parity](../docs/architecture/design.md#scope-and-constraints) with narrow, validated actions to inspect and change settings. Keep protected files, login, sending and confirmation controls private. Apply ordinary operation IDs, history and undo to agent edits. Cover discovery and permissions.

### Verification and guides

Test old workspaces, different pairs, recommended effort changes, unavailable selections, reconnect, two windows, restored settings, history and retries. With a deterministic App Server fixture assert actual protocol fields and absence of unexpected turns. Exercise both entry points, the folder command, keyboard access and small panels in a disposable browser workspace. Follow project checks and independent review. An authenticated model call requires permission.

Update [workspace](../docs/product/workspace.md), [Chat](../docs/product/codex.md), [search](../docs/product/search.md), [skills](../docs/product/skills.md), [agent tools](../docs/architecture/tools.md), [design](../docs/architecture/design.md), [data model](../docs/architecture/data-model.md) and [operations](../docs/operations/README.md) for the shipped behavior, catalog availability and portability.

## Plan

- [x] Read the Codex catalog and validate the selected pair for each attempt.
- [x] Save workspace choices with history, undo and tool access.
- [x] Build Settings and keep folder visibility available offline.
- [x] Update guides and check protocol, browser scenarios and the full suite.
- [x] Resolve independent review findings and refresh the local test service.

## Log

- Keep each model and effort together when writing or undoing. A later change to the same pair can keep an earlier change in place. This avoids combining a restored model with an unsupported level.
- Recheck the catalog in each fresh CLI process. This costs a local protocol exchange and catches choices that disappeared since connection. An explicit refresh updates the picker.
- Use the existing test service and a single integrated review for both tasks. An isolated build keeps partial UI changes off the running service.
- Review found that an invalid field could block both modes. Validate the pair for each mode independently. Omit unrelated protected settings from agent history details.
- Keep a rejected draft in memory during a visit to Settings. For an accepted one-off, keep just the latest request ID in the current tab for retry. Closing the tab ends that shortcut.
- The first project run was interrupted after 219 passes. A fresh run completed under a transient user service. Restarted the existing local test service after checking for pending work and verified both Settings groups in Chromium.
