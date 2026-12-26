---
status: done  # todo | done | dropped
priority: p1  # p1 (high) | p2 | p3 (low)
created: 2026-12-27
---
# Read GitHub through the Codex MCP connection

## Summary

Use the GitHub connection already configured for Codex to read repositories on demand from Chat and Search Space. Ask for a project description and dated milestones with links to the commits, then review and undo the note edit in Space.

## Decisions

- Connect once for all workspaces under one Linux account. Space has no token form or separate credential store.
- Share the official read-only GitHub connection. Keep other personal tools and settings isolated.
- Let the agent inspect any files and changes the connection permits. Keep GitHub unchanged.
- Read on demand. Leave other sources, synchronization and external writes for later.

## Outcome

Chat and Search Space can [research a GitHub project](../docs/product/codex.md#research-a-github-project) through the VM account's [read-only Codex connection](../docs/operations/README.md#github-through-codex). Space accepts the official endpoint and a limited set of repository reads. It stores no token. Each configured attempt waits for tool discovery, with a five-second GitHub startup timeout.

All 357 tests passed, including native Codex CLI 0.177.1 with simulated GitHub and model responses. The backlog check, build and LikeC4 validation passed. Independent review caught a startup race. The corrected version passed a second review. Live GitHub access and signed-in model behavior remain unverified. Other sources remain in [27wk](27wk-evaluate-connected-personal-information.md).

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Implement the [agreed brief](4ihw-read-github-through-the-codex-mcp/product.md) for the signed-in Codex CLI in the VM. Read only the enabled user-level GitHub MCP entry for the official read-only endpoint and the token variable it names. Keep credentials out of prompts, logs, arguments, scripts, transcripts and the workspace. Preserve the private tools, isolation and all unrelated work when GitHub is absent, unavailable or misconfigured. Do not mount global configuration or open access for other servers.

Show how to configure, verify and remove access. Guide Codex to read the relevant files, cover history across pages, cite commits, report gaps and use normal note edits. Update the product, tools, operations and architecture guides, diagrams and access notice. Verify with disposable profiles and deterministic services. Live GitHub and signed-in model calls are outside the checks.

## Plan

- [x] Read and validate the personal GitHub MCP entry in isolation.
- [x] Connect the private Codex runtime with a read-only tool policy and protect credentials.
- [x] Cover the project note scenario, failed access and disconnection offline.
- [x] Update guidance, disclosure, guides and system diagrams.
- [x] Run project checks and address independent review findings.

## Log

- Reuse the Codex account configuration across workspaces. This avoids separate credential storage but relies on the service receiving the token variable when it starts.
- Parse the user file with a pinned TOML parser. Ignore unrelated sections and decline unknown GitHub options so custom transport, headers and approval rules cannot silently change meaning. Nonstandard entries need adjustment.
- Use only the exact hosted read-only URL and a fixed set of repository reads, further narrowed by configured tool lists. Pass the selected value over a pipe to bubblewrap. This leaves approved tools callable without prompts and requires checking the list on upgrades.
- The installed native CLI worked against local HTTP substitutes inside its offline namespace. The simulated model used two pages of commits to update a note. Undo restored the original. A rejected token still allowed an unrelated edit. Live permissions and model judgment remain unverified.
- Independent review reproduced a first-turn race with slow GitHub startup. Wait for named tool discovery on each configured server before sending the prompt. A delayed offline fixture covers the fix. The cost is waiting for GitHub discovery on each configured attempt, including unrelated requests.
