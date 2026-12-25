---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-25
---
# Remove manual view creation from Search Space

## Summary

Remove **New view** from the **Views** tab in Search Space. Writing code and JSON in a form is too complex for this workflow. Users can ask Codex to create a view, then browse it in **Views** and save variants with **Save view**.

## Decisions

- Keep **Views** focused on finding and opening existing views.
- Keep creation through Codex and saving settings from an open view.

## Outcome

Removed **New view** and its code entry form. Users can ask Codex for a custom view and use **Save view** to keep their settings. Existing views and files are unchanged. Updated the [views guide](../docs/product/views.md#create-a-view), technical design and SDK guide.

All 268 tests, the build and the backlog check passed. Independent review found no issues. No follow-up tasks.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Remove the **New view** button, the manual code entry form and the client state that supports it. Keep the **Views** catalog, filtering, navigation and **Save view** dialog working. Preserve Codex creation through `saveCustom`, existing views, the SDK and the storage format. Update the product guide, technical design and SDK instructions. Leave the historical prototype and completed tasks intact.

## Plan

- [x] Remove manual creation from the client and keep the settings dialog.
- [x] Cover the absence of the button and retain browser coverage of HTML views, creation, reopening and variant saving.
- [x] Update the views guide, SDK and technical design.
- [x] Run project checks and resolve independent review findings.

## Log

Remove the unused form logic with its only entry point. Users who previously pasted code into this dialog can ask Codex to create the view. Keep the service action available to Codex.

The browser regression found the button on the previous build and passed after the change. It waits for the custom entry to appear before checking the catalog.

On disposable workspaces, Chromium at 390 and 1280 px showed both built-in views with an empty query and no creation button even when a search had no matches. Filtering for Graph, pressing Enter and saving a named variant worked at both widths. Independent review found no issues.

The initial test process terminated before reporting results. A fresh run of `bk check && npm test && npm run build` passed with no skipped tests. Codex creation used a deterministic driver. No authenticated model calls were made.
