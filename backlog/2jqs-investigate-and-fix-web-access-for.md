---
status: done  # todo | done | dropped
priority: p1  # p1 (high) | p2 | p3 (low)
created: 2026-12-24
---
# Investigate and fix web access for Codex in Space sessions

## Summary

In a Space session, Codex reported that it had no internet access and could not look up information online. Reproduce the problem and check which web tools Space makes available to Codex, what the session instructions say and whether requests reach the public web.

Fix the cause so a user can ask Codex in Space to look up current information and get an answer with a link to the source. Verify the lookup from a Space session and check that Codex explains any actual access limits accurately. Keep [isolated scripts](../docs/architecture/tools.md#isolation) offline.

Restore terminal commands, Code Mode, image viewing and generation, and subagents. Explain the effect on privacy, control of edits and usability.

## Decisions

- Use live public search. Keep commands offline and separate from account credentials.
- Give helpers read access and reserve edits, questions and window controls for the main agent.
- Copy only selected images into the temporary session. Save generated images through the normal upload and undo flow.

## Outcome

Space explicitly disabled web search at launch. It now requests live results, shows search progress and asks for direct links. [Agent tools](../docs/architecture/tools.md#codex-capabilities) include an offline terminal, optional Code Mode, image viewing and generation, and read-only subagents. External searches can expose query text. The model receives images it views. Parallel work and image generation can use more account capacity.

**Signed-in checks.** On 2026-12-24, CLI 0.177.1 in disposable workspaces returned search results and opened a public page. The version and date in Chat matched the [Node.js release post](https://nodejs.org/en/blog/release/v26.15.1). Codex distinguished an unreachable `.invalid` address from disabled search. It read a note, streamed a reply, stopped and reconnected.

Chat also returned interactive terminal output, a Code Mode result, an accurate description of a test image and a marker read by a subagent. One generation produced a single upload and a 1254 × 1254 preview in Chromium.

**Offline checks.** All 184 tests, the build, backlog check and LikeC4 validation passed. Independent review findings were addressed. A local provider verified that the helper could run a command but could not save a note. Simulated image results verified reopening Chat through history, deletion confirmation, undo and redo. The [optional web check](../docs/operations/README.md#release-checks) alone verifies only a search attempt and a release link.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Exercise the installed CLI 0.177.1 using an offline provider and disposable files. Check real model-facing tools and policies as well as browser output. Keep the workspace outside the signed-in process, commands offline, credentials out of tools, deletion approval with the user and edits in Space history. Test Stop and separate attempts. Distinguish fixture checks from authorized account checks.

## Plan

- [x] Reproduce the missing tool, compare search modes and inspect other launch restrictions.
- [x] Restore web search, Code Mode and subagents in the private CLI.
- [x] Provide interactive terminal commands in the isolated script environment.
- [x] Support viewing workspace images and receiving generated images.
- [x] Verify tools, progress, links, cancellation and isolation offline. Report signed-in coverage separately.
- [x] Update user guidance, architecture and operations. Run the project checks and independent review.

## Log

- The original CLI set web_search to disabled. The offline provider saw no search tool. Removing the override defaulted to cached. Live advertised external web access and preserved the read-only thread and offline script environment.
- Enabling the native shell advertised commands in the login container but even pwd failed. Keep the private CLI free of a general shell and connect terminal tools to Space's separate analysis process.
- Use the sibling host for Code Mode when installed. Keep private tools direct. Ephemeral threads cannot fork their history, so tell Codex to supply self-contained tasks with fork_turns set to none. Check thread identity in MCP metadata before any mutation.
- Independent review reproduced a silent generation failure, a truncated GIF being saved and a failed search producing a completion event. Handle failures explicitly, check container structure and describe the web check as evidence of an attempt. Apply corrected final citations to one-off replies.
- The signed-in image check verified the upload and browser preview. The initial reload check assumed Chat would reopen automatically. Replay with a simulated upload and reopen the conversation through Chat history to check persistence and reversal without using another generation.
- Track the intermittent Files keyboard navigation failure separately in [diar](diar-keep-keyboard-focus-on-the-intended.md).
