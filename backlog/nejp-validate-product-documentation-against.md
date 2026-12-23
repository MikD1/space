---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Validate product documentation against Space and move planned features to the backlog

## Summary

Give Space a short product overview and focused guides that describe what people can do today. Check the existing brief against the running product, retire release labels across the documentation and move unfinished work into actionable backlog tasks.

## Decisions

- Describe the product people can use now and keep the interactive prototype as a reference.
- Preserve the agreed rules for each workflow in focused guides.
- Give unfinished work its own tasks. Keep exploratory ideas distinct from commitments.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Validate [the product brief](../docs/product/README.md) against the implementation, tests, [design](../docs/architecture/design.md) and [release evidence](vwht-release.md#outcome). Keep a short introduction, user journeys and links to current feature guides. Retain the prototype. Remove product version labels throughout the repository documentation, including links, without changing unrelated technical versions or losing historical evidence. Capture documented gaps and deferred features with bk, avoid duplicates and preserve dependencies. Check internal links, backlog, tests and build. No changes to application behavior or live calls.

## Plan

- [x] Compare the brief, design and prototype boundaries against implementation and tests.
- [x] Create separate backlog tasks for incomplete features and proposals.
- [x] Publish a short product overview, focused guides and consistent references across the documentation.
- [ ] Check links and version labels and run the project checks.
- [ ] Complete an independent review and address findings.

## Log

- Use the existing product index as the entry point so repository links stay valid. Move detailed anchors to the corresponding guides and update callers together.
- Verified document extraction in `server/tools.ts` and the disabled image tool in `server/codex-sandbox.ts`. Track transcription separately. A picture in a note cannot by itself supply text to Codex.
- Treat a missing workflow described as available as normal priority. Keep exploratory proposals at low priority to avoid committing to an unapproved roadmap. An explicit exclusion alone, such as a dedicated vault importer, does not imply a requirement.
- Renamed the completed visual audit task and its attachment folder together. The task ID and screenshot bytes stay unchanged. Internal references follow the new paths. External bookmarks to the old paths may need updating.
- Kept the prototype and the release report as evidence. Moved the remaining multi-device, view trust and edit quality proposals from the design into the backlog so they are discoverable alongside product work.
