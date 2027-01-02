---
status: done
priority: p2
created: 2027-01-02
---
# Provide an on-demand Space workspace maintenance skill

## Summary

Give owners a skill they can call after an upgrade or whenever their instructions, procedures and custom views need a review. Compare smaller versions against the same examples, preserve behavior and summarize the results in Chat.

## Decisions

- Offer a copyable, opt-in example. The owner chooses which workspace receives it.
- Keep routine requests small and allow an audit without edits.

## Outcome

The optional [maintenance skill](../docs/product/examples/space-maintenance/SKILL.md) compares two rounds against the same examples and reports the results in Chat. [Installation and usage](../docs/product/skills.md#review-a-workspace-after-an-update) cover audit, applying verified changes and requesting independent checks. No personal data or installed guidance changed.

Open custom views are skipped because code changes can discard unsaved forms. Save and close them in every window before a run. [hviu](hviu-protect-unsaved-custom-view-forms.md) tracks protection in Space.

---

# Agent notes

## Spec

Provide a self-contained Space skill with several optimization rounds, current tool and SDK discovery, checks for all personal skills and custom views, clear edit boundaries and a short report. Explain placement and invocation. Leave the core and user data untouched.

## Plan

- [x] Write the skill and document installation and invocation.
- [x] Check discovery, on-demand reads and edit paths in a disposable workspace.
- [x] Run project checks, review independently and commit.

## Log

- Keep the example outside the shipped core. A personal copy adds only a catalog entry to routine requests, at the cost of manual installation and updates.
- Compare two candidates on the same cases before saving. Skipping uncertain edits may leave more text or older view code, but protects exceptions and every variant of shared code.
- An offline Space and Chromium check installed the example, verified catalog delivery and an exact read, and exercised revision checks, shared code edits and undo on disposable fixtures. Two variants kept distinct filters and controls. The workspace also contained a custom view without variants. Undo restored the original bytes.
- In a separate walkthrough with synthetic results, audit made no changes and Run selected only a verified preference edit. Both rejected an ambiguous date format and a shared loader that broke one variant. This checks interpretation only. No signed-in Space assignments or personal workspaces were used.
- The first project run reproduced [juvq](juvq-investigate-intermittent-lost-reply.md) at line 52. The unchanged daily check passed in isolation.
- Independent review identified the risk to unsaved forms. Reproduced it with a disposable expense editor. Added the open-view check and warning, rechecking variants before saving and isolating mock tests from real files. The reviewer confirmed the fixes.
- Verified the final 2,886-byte example via `patch` in a fresh offline workspace. The next request included a 198-byte JSON catalog entry. An explicit `read` returned the complete file. Verified referenced action schemas and local guide links.
- The complete rerun of `bk check && npm test && npm run build` passed with 505 tests and no skips.
