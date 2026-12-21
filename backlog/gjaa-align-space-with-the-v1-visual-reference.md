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

- [x] Reproduce the baseline and add coverage for the invisible calendar action.
- [x] Correct shared typography, controls, navigation, Files and responsive layout.
- [x] Align the remaining screens and dialogs against the audit.
- [ ] Compare updated screenshots, run the project checks and obtain independent review before requesting merge approval.

## Log

- The audit covers the build at `6aec36a`. It used a disposable workspace and a simulated agent. No application changes were made during capture.
- A mouse regression test reproduced the hidden Apply date control before the fix. Touch emulation passed on that build. The button inside the open picker must stay visible independently of the row.
- Reuse the two Inter files and OFL notice embedded in the prototype. Both bundles register the fonts from bytes to preserve offline loading and the frame network policy. This adds about 67 KB of fonts per bundle before encoding.
- Keep the extra grouping filter, history shortcut, icon choices, file extensions in accessible paths and the .space toggle. They take some of the horizontal space used by demo-only controls.
- The plus beside the tabs is a shortcut for the existing Search Space and open-in-new-tab actions. It shares the normal command set and creates no empty tab. The default Ask action and the single row of tabs are unchanged.
- Limit previews to a line of locally available text. For link and mention suggestions, fetch only visible ordinary notes after typing settles. For history, reuse the last saved message and known assignment date. Omit missing metadata. The extra reads and small in-memory caches avoid changes to stored files.
- Keep the calendar anchored beside the trigger in a native dialog with explicit Cancel and keyboard dismissal. Retain the actual connection disclosure and change review controls even where they make a panel taller than the prototype.
