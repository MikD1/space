---
status: done  # todo | done | dropped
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

The [product overview](../docs/product/README.md) now takes 23 lines instead of 604. It links to nine short guides. Updated the project instructions, design, operations and task references. Preserved the prototype and release evidence. No application behavior changed.

Created 29 follow-ups. Three address gaps in the old description, covering [photo and scan transcription](vsfj-transcribe-workspace-photos-and-scanned.md), [direct task links in notifications](vsr7-open-the-changed-task-from-a-codex.md) and [file comparisons beyond Markdown](sbgw-review-and-compare-revisions-beyond.md). The other 26 are low-priority proposals and evaluations. [All follow-ups](#follow-ups) are grouped by topic below.

Backlog validation, 156 tests, the build, internal links and five focused checks passed. Independent review confirmed the fixes. No signed-in model calls were made.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Validate [the product brief](../docs/product/README.md) against the implementation, tests, [design](../docs/architecture/design.md) and [release evidence](vwht-release.md#outcome). Keep a short introduction, user journeys and links to current feature guides. Retain the prototype. Remove product version labels throughout the repository documentation, including links, without changing unrelated technical versions or losing historical evidence. Capture documented gaps and deferred features with bk, avoid duplicates and preserve dependencies. Check internal links, backlog, tests and build. No changes to application behavior or live calls.

## Plan

- [x] Compare the brief, design and prototype boundaries against implementation and tests.
- [x] Create separate backlog tasks for incomplete features and proposals.
- [x] Publish a short product overview, focused guides and consistent references across the documentation.
- [x] Check links and version labels and run the project checks.
- [x] Complete an independent review and address findings.

## Log

- Use the existing product index as the entry point so repository links stay valid. Move detailed anchors to the corresponding guides and update callers together.
- Verified document extraction in `server/tools.ts` and the disabled image tool in `server/codex-sandbox.ts`. Track transcription separately. A picture in a note cannot by itself supply text to Codex.
- Treat a missing workflow described as available as normal priority. Keep exploratory proposals at low priority to avoid committing to an unapproved roadmap. An explicit exclusion alone, such as a dedicated vault importer, does not imply a requirement.
- Renamed the completed visual audit task and its attachment folder together. The task ID and screenshot bytes stay unchanged. Internal references follow the new paths. External bookmarks to the old paths may need updating.
- Kept the prototype and the release report as evidence. Moved the remaining multi-device, view trust and edit quality proposals from the design into the backlog so they are discoverable alongside product work.
- Independent review found a missing task for comparisons outside Markdown, a missing API declaration and outdated settings in the bookshelf example. It also identified stale descriptions of deployment and write recovery, and missing first-use guidance for file actions and keyboard focus. Checked the implementation and corrected each issue.
- The project suite ran on this VM with disposable data and simulated model responses. No tests failed or skipped. The build reported the existing bundle size and Lucide directive warnings. No separate host or VM was tested.
- Five disposable checks exercised the published task list and shelf, document extraction, one-off notification details, the saved shelf layout and history for a text attachment. Corrected the temporary notification check to use the opening bracket offset. The checks confirmed all three gaps. The reviewer rechecked the changes and found no open issues.
- Checked relative links, Markdown headings, tables, prototype routes and version labels. The retrieval skill's sample note and PDF links are paths inside a user's workspace. Kept its guidance unchanged.

### Follow-ups

| Area | Tasks |
| --- | --- |
| Gaps in documented behavior | [vsfj](vsfj-transcribe-workspace-photos-and-scanned.md), [vsr7](vsr7-open-the-changed-task-from-a-codex.md), [sbgw](sbgw-review-and-compare-revisions-beyond.md) |
| Workspace selection, groups, layouts and commands | [7w74](7w74-design-workspace-selection-and-recent.md), [n98m](n98m-design-split-panes-and-tab-groups.md), [d885](d885-design-reusable-window-layouts.md), [9qd9](9qd9-explore-custom-commands-and-keyboard.md) |
| Editing, embedded views, backlinks, graph and PDFs | [eu6v](eu6v-compare-visual-editing-blocks-and-live.md), [hp7z](hp7z-explore-embedding-live-views-in-notes.md), [sdj8](sdj8-explore-backlinks-for-the-open-note.md), [eyqi](eyqi-explore-a-graph-of-linked-notes.md), [d7mj](d7mj-evaluate-ways-to-open-pdf-sources.md) |
| Task fields, voice, launcher and prompt drops | [r8je](r8je-design-optional-task-details-and.md), [t8p6](t8p6-explore-voice-input-for-space.md), [zgjq](zgjq-explore-opening-search-space-from-other.md), [hjp8](hjp8-explore-dragging-files-into-codex.md) |
| Recovery, multi-device access, view trust and edit quality | [c2a3](c2a3-explore-restoring-a-whole-workspace.md), [p4mg](p4mg-assess-access-from-multiple-devices.md), [j5ds](j5ds-evaluate-trust-prompts-for-custom-views.md), [dsys](dsys-compare-codex-editing-quality-on.md) |
| Permissions, automation and agent integrations | [53su](53su-evaluate-file-and-folder-permissions.md), [hk3e](hk3e-design-scheduled-assignments.md), [55au](55au-design-assignments-triggered-by-new.md), [4rma](4rma-explore-a-choice-of-integrated-agents.md), [nq74](nq74-evaluate-access-for-external-agents.md) |
| Connected sources, Telegram, media and health records | [27wk](27wk-evaluate-connected-personal-information.md), [cat4](cat4-design-a-telegram-to-calendar-workflow.md), [9rdw](9rdw-explore-enriching-books-films-and-shows.md), [97db](97db-explore-a-health-history-timeline.md) |
