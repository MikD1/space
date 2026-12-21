---
status: todo
priority: p2
created: 2026-12-22
---
# Align Space with the v1 visual reference

## Summary

Bring the shared screens in Space back in line with the [prototype](../docs/product/mockup.html). The [visual audit](gjaa-align-space-with-the-v1-visual-reference/README.md) lists 37 differences across Files, tabs, notes, Tasks, search, Chat, history and dialogs, with measurements and 16 screenshot pairs.

Start with the invisible **Apply date** button on desktop and the missing offline Inter font. Then correct the icons, colors, spacing and layouts. At phone width, the two example tabs should fit and the active document should remain easy to identify.

## Decisions

- Use the prototype for visual details and the [v1 scope](../docs/architecture/design.md#first-version-scope-and-constraints) for behavior. Keep the extra grouping, editing, search, review and recovery controls available.
- Preserve the prototype as a reference. Exclude its outer frame, reset controls, workspace switcher and split panes.

## Outcome

Pending implementation.

---

# Agent notes

## Spec

Use the [findings and reproduction steps](gjaa-align-space-with-the-v1-visual-reference/README.md) as the checklist. Compare the same content and states after fonts load. Resolve each visual difference or record the v1 requirement that warrants a remaining difference. Treat data-dependent labels, ordering and capabilities as context. Keep the [product brief](../docs/product/README.md) current if visible behavior changes.

- Verify that Apply date stays visible and operable by mouse, keyboard and touch in both a note and Tasks, including after the pointer leaves the row.
- Verify offline rendering of Latin and Cyrillic text on a machine without Inter installed. Match type metrics, icon geometry, component colors, spacing, focus and hover states.
- Repeat the desktop, short, tablet and phone comparisons. Check tab overflow, filtering, dates, selection, panel resizing, search, save and delete confirmation, chat and undo. Preserve accessible names and keyboard navigation.

## Plan

- [ ] Reproduce the baseline and add coverage for the invisible calendar action.
- [ ] Correct shared typography, controls, navigation, Files and responsive layout.
- [ ] Align the remaining screens and dialogs against the audit.
- [ ] Compare updated screenshots, run the project checks and obtain independent review before requesting merge approval.

## Log

- The audit covers the build at `6aec36a`. It used a disposable workspace and a simulated agent. No application changes were made during capture.
