---
status: done
priority: p2
created: 2027-01-02
---
# Minimize Space guidance with comparative agent trials

## Summary

Audit what Space sends to Codex by default and on demand. Reduce the shipped text and check real assignments at successively smaller sizes. Preserve personal workflows and safeguards.

## Decisions

- Measure Space-controlled inputs separately from workspace content and the CLI's own context.
- Use disposable workspaces and synthetic data for authorized signed-in tests. Keep personal files intact.

## Outcome

Across [seven variants and 61 signed-in assignments](fw88-minimize-space-guidance-with/verification.md), the selected [core](../guidance/instructions.md) and five private tool definitions fell from 7,235 to 4,901 UTF-8 bytes. The [view guide](../sdk/README.md) fell from 30,038 to 12,804 bytes. Space still sends owner preferences in full and skill bodies on demand.

All nine final assignments passed. The agent schema now advertises the actual 4 KiB byte range, while browser reads retain 256 KiB. No access, storage or protocol migration is needed. See [juvq](juvq-investigate-intermittent-lost-reply.md) for a separate intermittent browser check.

---

# Agent notes

## Spec

Compare the installed core, tool descriptions, action discovery, SDK reference and personal guidance delivery. Keep argument contracts, permissions, history, owner content and on-demand selection intact. Verify outcomes and side effects, include a smaller control, record coverage and limits and update the guides.

## Plan

- [x] Inventory delivery surfaces and measure the baseline.
- [x] Exercise comparable signed-in assignments on disposable data over multiple rounds.
- [x] Select and test compact guidance, tools and SDK.
- [x] Record measurements, limitations and documentation.
- [x] Run project checks and independent review, resolve findings and commit.

## Log

- Use raw UTF-8 bytes for reproducible measurements. Core and tool payloads are observable before CLI formatting. Token counts and billing depend on the provider.
- Keep the skill catalog and preference format intact. Removing the canonical paths or skipping skill reads can silently disable an owner's rules. Shortening owner content could change its intent.
- The 707-byte control lost completion records and put rules in ordinary files. The 1,539-byte trial misclassified requested edits. Retain the protocol details and cross-tool safeguards.
- In the 1,994-byte case an instruction to mark inputs still missed every marker on a read-only task. Keep that case explicit and show relative reply link syntax. Explain the window command envelope once and keep action-specific advice in discovery.
- Independent review found that Space can save images its renderer cannot embed. Restrict embeds to supported formats and link others. Check both cases with a deterministic downloader and a real agent.
- The first project run failed the daily task retry assertion. It passed unchanged in isolation. Track the timing issue separately in [juvq](juvq-investigate-intermittent-lost-reply.md).
- Independent review confirmed the fix. The final `bk check && npm test && npm run build` passed all 505 tests with no skips. Checked the guide against all 51 actions and 22 window operations and validated the local Markdown links.
