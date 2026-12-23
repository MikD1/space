---
status: todo  # todo | done | dropped
priority: p3  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Assess access from multiple devices

## Summary

Explore opening one workspace from multiple devices without replicating the entire folder to each client. The current service uses a local VM and a forwarded loopback port.

## Decisions

- Keep files and history with the service so clients need only the data they use.
- Treat remote sign-in and local device caches as separate decisions.
- Protect drafts when two people or devices change the same note.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Compare [local deployment](../docs/architecture/design.md#running-space) with a hypothetical hosted workspace. Document public exposure risks, identity, device storage, revocation, concurrent edits and offline failure. Record the recommendation and operations implications here. Leave the service local and do not deploy anything.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
