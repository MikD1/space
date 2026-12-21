---
name: space-view-author
description: Create or revise an interactive Space view, share its implementation across variants and expose its state and actions.
---

# Author a Space view

1. Read the installed [API 1 reference](../../README.md). Load the closest working example with the Space `example` action. Choose `overview` for repeated task rows or `bookshelf` for a custom layout. The [example directory](../../examples/) in the installation also contains the complete sources.
2. Inspect the active tab and read a small sample of the requested notes. Confirm the source convention, live filters and intended edits. Keep the user's text and language. Use the existing action catalog and queries to find sources, tasks and images. Handle missing notes, incomplete index coverage and additional pages.
3. Give the implementation a stable ID. Keep code in `{api:1, html, css, js}` and variant settings in a separate object. Store portable paths in `source`, `folder` or `sources`. Keep derived data out of settings. Use a valid default when a saved sort option is unavailable.
4. Compose `Space.ui` controls where useful. For custom rendering, use `var(--ink)`, `var(--space)` or canvas colors from `Space.theme`. Give every interaction a keyboard equivalent and a visible focus indicator. Treat note contents as text. Use `Space.query('attachment', {note, path})` for referenced images.
5. On each render, publish current filters and exact named actions. On selection, publish the selected source path and range along with the relevant item. Use `Space.ui.controls(showError)` or declare the operations directly. Repeated occurrences of the same task use the same source revision, box and operation. Bind the original input event before any asynchronous work. Leave confirmations to the host.
6. Subscribe to changes, render once on startup and ignore late reads. Opening, refresh and notifications must only read data or change temporary state. Give errors a visible recovery path. Never try to obtain browser credentials, start assignments from a frame or manufacture user input.
7. Open a temporary preview through the Space window command `temporary`. To save a new implementation, use `saveCustom` with its first settings and source. Further variants reuse the ID. To revise shared code, use `loadSource` to check all affected variants, then `updateSource` with the returned revision and complete source. Avoid overwriting independent settings.
8. Apply the [review skill](../space-view-review/SKILL.md). Report the source convention, any shared changes and which checks actually ran.
