---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-26
---
# Keep the new tab button beside long tab titles

## Summary

Opening a note with a long filename leaves a large empty space between the last tab and the **+** button. Keep the button beside the visible tabs when their titles are shortened. Preserve horizontal scrolling when the tabs no longer fit.

## Decisions

- Keep the existing tab widths and toolbar spacing. Let a single tab shrink to fit the available space.
- Keep the button outside the scrolling row so it stays available when many tabs are open.

## Outcome

The **+** button now follows the visible edge of the last tab. The reported long title leaves the usual 7 px gap on desktop. Short titles stay compact and the button remains available when the row scrolls. Updated the [workspace guide](../docs/product/workspace.md#tabs-and-navigation) and added a [browser regression test](../test/visual.test.ts).

All 325 tests, the backlog check, the build and independent review passed. Additional checks in Chromium and WebKit covered widths from 320 to 1440 px. No follow-up tasks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

In a wide window, a long title should end in an ellipsis and leave the normal toolbar gap before **+**, both alone and next to another tab. Keep short titles compact. In a narrow window the close button on a single tab must remain visible and multiple tabs must still scroll to the active one. Update the [workspace guide](../docs/product/workspace.md#tabs-and-navigation). Leave tab actions, storage and the prototype alone.

## Plan

- [x] Reproduce the gap in a disposable workspace and isolate its cause.
- [x] Cover long titles in a browser test and verify the failure before the fix.
- [x] Correct the tab sizing and update the workspace guide.
- [x] Run the project checks and complete independent review.

## Log

In Chromium the reported filename produced a 536 px strip around a 212 px tab. The percentage in the maximum width depends on the strip itself. Chromium reserves space for the full title before clipping the tab, leaving a 331 px gap to the button. A short filename with the same note text left the usual 7 px gap.

Use the existing pixel caps when sizing the strip. Only a sole tab can shrink so its close button fits on a phone. Shrinking all tabs would squeeze titles instead of scrolling. The new browser test failed at 331 px before the change and passed at 7 px after it.

The first full run stopped after 268 successful tests. A fresh run of `bk check && npm test && npm run build` completed with no failures or skipped tests. Independent review found no issues. Checks used disposable workspaces and local substitutes. No authenticated model calls.
