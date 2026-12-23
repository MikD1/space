---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Design workspace selection and recent folders

## Summary

Explore opening an existing folder from Space and returning to a recent workspace without manually restarting the service. Compare the launcher with changing workspaces from Files.

## Decisions

- Start with folders that the service can reach. A host path may be meaningless in the VM.
- Keep one workspace active per instance to protect its history and conversations.
- Make switching explicit so a stale tab cannot act on a different folder.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Try Open folder → Drafts → Open and the switcher in the [launcher prototype](../docs/product/mockup.html#start). Specify first use, recents, cancellation, missing roots, unsaved drafts and running assignments. Check against [session isolation](../docs/architecture/design.md#one-workspace-per-instance). Record the proposed flow, storage for recents and any service changes here before planning implementation.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
