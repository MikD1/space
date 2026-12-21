---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-21
---
# Explain Space agent tools and skills

## Summary

Explain how Codex works in Space and which skills ship with it. A developer should be able to follow a request, understand who can change files and find the editable instructions without reading TypeScript. Present v1 as implemented and retire its one-time queue instructions.

## Decisions

- Give the tool reference and the skill list separate short pages with direct links from the project overview.
- Keep the agreed scope and the completed task records. Use the release report for verification limits.

## Outcome

The [README](../README.md) now leads to the [agent tools](../docs/architecture/tools.md) and [six built-in skills](../docs/product/skills.md). The guides show what Codex can do, how edits reach the workspace and how to change the instructions. The project describes v1 as implemented and links to the verified release scope. No product behavior changed.

---

# Agent notes

## Spec

Document the two private tools, data and window actions, safety boundaries, skill loading and workspace overrides. Include a realistic example. Verify names against the actual catalog and bundled files. Refresh the entry points and remove obsolete directions for starting v1. Keep product behavior, code, the reference prototype and generated diagrams unchanged.

## Plan

- [x] Check the release state, project rules and runtime sources.
- [x] Explain the tools and list the bundled skills with practical examples.
- [x] Update navigation and retire the initial queue instructions.
- [x] Check the documentation against the running service, validate links and run the project checks.
- [x] Obtain independent review and record the result.

## Log

- Use local `v1` as the base for this follow-up. It contains the implemented product. The designated main branch still has only the original plan. Keep the task separate for merge approval.
- The private catalog includes seven extra actions and excludes browser-only operations. Check it through an active disposable assignment to avoid publishing the broader shared schema as the agent interface.
- Link the two guides from the README and their parent documents. Retire the one-time run instructions and repair links in two completed tasks. Their outcomes and the original v1 requirements remain unchanged.
- Compared the action and command tables with the running service's catalog. All 40 actions and 23 commands matched. Replayed the JSON and patch examples with a controlled model driver in Chromium. A repeated save returned the same change ID. Using the live window revision opened a second tab. The patch updated the visible text and produced the second history entry.
- Verified all six bundled skill texts, the new trip-budget example, local overrides, missing-only installation and the 64 KiB limit in disposable workspaces. No model or account access was needed.
- Independent review found an omitted naming step and ambiguity about lost replies. Restore the name and Enter instructions. Distinguish direct edit retries from a one-use view action, for which a repeat can be rejected.
- Project checks passed on this VM, including `bk check`, 148 tests with no skips, the TypeScript and Vite build, and LikeC4 validation. After the review fixes, all 13 targeted tests and both documentation examples passed again. Independent re-review confirmed both corrections.
