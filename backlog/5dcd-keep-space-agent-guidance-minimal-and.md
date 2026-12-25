---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-25
---
# Keep Space agent guidance minimal and set up personal workflows

## Summary

Give Space one readable set of agent instructions. Let owners start with their own notes, set up a first workflow in Chat and save personal rules and skills as they go. Keep unrelated procedures and tool details out of routine requests.

## Decisions

- Space owns the common instructions. Users own their workspace preferences and reusable workflows.
- Offer optional setup on the start page. Keep ordinary writing available offline.
- Save explicit preferences and agreed workflows. Ask before turning an observed pattern into a rule.
- Design for a first release. Skip migration and compatibility with earlier test builds.

## Outcome

Space supplies one [core](../guidance/instructions.md). Owners can start writing immediately or open an editable [setup draft](../docs/product/skills.md) and agree on a workflow. Personal preferences and skills live in the workspace with normal review and undo. Editing a heading keeps their filenames stable.

A request lists skill names, paths and short summaries. Bodies, action schemas and SDK details load on demand. The [tool guide](../docs/architecture/tools.md#request-context) shows how to inspect what Space supplies. In one empty-workspace example the core and Chat request together took 4,953 UTF-8 bytes, down from 14,568 for the same message. This excludes the CLI's own context and later tool results.

All 292 offline tests, the build and independent review passed. The [Change history test](gm3j-investigate-an-intermittent-change.md) timed out once and passed four isolated runs and the full rerun. Live model judgment about setup, preferences and skill selection remains unverified.

Restarted the local test service on port 4317 with a fresh workspace and retained the previous folder separately. Verified the served build and both setup entry points in Chromium without connecting Codex or creating personal files.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Implement the [agreed brief](5dcd-keep-space-agent-guidance-minimal-and/product.md). Keep behavior in one shipped Markdown file. Send the mode, retry state, owner preferences and small skill catalogue as data. Supply the selected procedure, SDK material and detailed action schemas on demand. Keep existing edit and access guarantees. Show what Space sends and retrieves without storing private prompt logs.

Offer setup through a regular Chat draft with no automatic assignment or default file installation. Cover empty and populated folders, manual edits, follow-up, undo, retries, tool discovery, isolation and unrelated requests. Update guides and architecture. Use offline substitutes. Refresh the local test service after verification.

## Plan

- [x] Add optional first-use setup and remove default installation.
- [x] Separate core guidance, workspace instructions, skill discovery and request state.
- [x] Load tool details and SDK references on demand and verify context delivery.
- [x] Update product, SDK, architecture and operations documentation.
- [x] Run project checks and independent review, then resolve findings.
- [x] Restart and verify the local test service with a fresh workspace.

## Log

- Keep the agreed product brief with this task so current guides can describe the working build. No migration or legacy recognition.
- Open a normal editable draft so setup uses ordinary access, history and undo. Reuse an untouched setup draft to avoid duplicates. The owner must send it.
- Read only the first 4 KiB for an explicit description or heading. Limit the catalog summary to 240 characters to keep unrelated steps out of the request. Skills without either still appear by folder and path.
- Use the in-process Node diagnostics channel for optional source tracing. Paths can be sensitive. Space stores no trace and cannot infer which files a shell command opened.
- Reproduced a skill disappearing when its matching H1 changed. Keep guidance filenames independent of headings so editing a title cannot disable the guidance. Renaming a file in Files still explicitly changes its role.
- Review identified ambiguous treatment of tool results and missing whole-folder progress guidance. Distinguish replies to `ask` and selected owner skills from untrusted material. Keep the revision and retry protocol for `enumerate` and `processed` in the core.
- Restore two safeguards flagged in review. Opening or refreshing a view only permits reads. Check the historical and current text before a full restore. Summarize the request data in the connection notice so owners can see what they share.
- Validated the four LikeC4 files and regenerated the views. Checked local Markdown links and the service bundle. The local browser smoke test found only Git and the empty pending area in the fresh workspace.
