---
status: todo  # todo | done | dropped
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

Pending review.

---

# Agent notes

## Spec

Document the two private tools, data and window actions, safety boundaries, skill loading and workspace overrides. Include a realistic example. Verify names against the actual catalog and bundled files. Refresh the entry points and remove obsolete directions for starting v1. Keep product behavior, code, the reference prototype and generated diagrams unchanged.

## Plan

- [x] Check the release state, project rules and runtime sources.
- [x] Explain the tools and list the bundled skills with practical examples.
- [x] Update navigation and retire the initial queue instructions.
- [ ] Check the documentation against the running service, validate links and run the project checks.
- [ ] Obtain independent review and record the result.

## Log

- Use local `v1` as the base for this follow-up. It contains the implemented product. The designated main branch still has only the original plan. Keep the task separate for merge approval.
- The private catalog includes seven extra actions and excludes browser-only operations. Check it through an active disposable assignment to avoid publishing the broader shared schema as the agent interface.
- Link the two guides from the README and their parent documents. Retire the one-time run instructions and repair links in two completed tasks. Their outcomes and the original v1 requirements remain unchanged.
