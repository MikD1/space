---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-26
---
# Render Mermaid diagrams in Markdown notes

## Summary

Show fenced Mermaid diagrams in Markdown notes so people can read flowcharts and other diagrams directly in Space. Keep the source portable and editable, and let readers recover the text when a diagram cannot render.

## Decisions

- Use the existing reading and source modes. Keep Mermaid text in the Markdown file.
- Render locally and display a static picture. Links and actions inside diagrams are inactive.
- Leave Chat, history and ordinary code examples as text.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Render fenced code tagged `mermaid` in the note reader using bundled Mermaid, offline. Use the existing Markdown parser. Show independent, readable diagrams including flowcharts and sequences. Keep large diagrams accessible in a narrow pane. If rendering fails, show a clear message and the original source for that block. Avoid executing diagram content, fetching external resources or placing generated markup in the application DOM.

Switching to Edit Markdown must expose the original source. Show the new diagram after changes and prevent stale previews. Preserve navigation to search hits inside a diagram, file bytes on open and normal handling of tasks, links, code, HTML and Chat. No new editor mode, storage format, service API or view plugin. Update the notes guide and technical design.

## Plan

- [x] Bundle a local Mermaid renderer and integrate it with reading mode.
- [x] Cover rendering, fallback, isolation, source editing and search in browser tests.
- [x] Verify real note examples at desktop and narrow widths and update the guides.
- [ ] Run the project checks, complete independent review and record the results.

## Log

Use the reader because Space edits literal Markdown in CodeMirror. This keeps the file portable and avoids trying to render partly typed diagrams. The author switches modes to preview changes. Restrict rendering to notes so that streamed Chat snippets, quotes and search highlights keep their existing behavior.

Load Mermaid 13 and each diagram type on demand in a single browser worker. The 50,000-character limit and five-second timeout keep individual blocks from stalling other diagrams. Display each result as an SVG image to keep generated styles and actions out of the reader. A wide image fits the note by default and can expand to its full width for legible labels.

The first two browser tests reproduced the missing diagrams before the change. Local Chromium and WebKit 2388 checks at 1280 and 375 px covered the guide example, Cyrillic labels, large diagrams, errors, size limits and reader zoom. All twelve diagrams from the architecture docs loaded without external requests. Two C4 diagrams omit the optional `fa:user` icon. Keep the standard Mermaid package without extra icon packs. The LikeC4 model validated and the export was unchanged.

Review found that a link to a diagram line could open at the top, tall diagrams could displace a selected passage or saved position, and dark themes could show white arrows on white. Treat direct line destinations as passages, restore the requested position as diagrams finish until the reader interacts, and give dark diagrams a dark background. A third browser test reproduced the layout shift before the fix. Chromium and WebKit both kept the paragraph in view after the fix.

The renderer keeps dark labels when only `themeVariables.darkMode` is set. Use a dark background for the five named dark themes. Resolve `auto` to the light reader's palette because WebKit can otherwise apply light text from the OS dark mode to the white page. A stalled worker test in Chromium showed source on timeout and rendered the next block successfully.
