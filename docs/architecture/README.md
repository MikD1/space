# Architecture

The [prototype](../product/mockup.html) is a self-contained HTML file. Its browser script renders the window, handles interactions and simulates workspace data and replies in memory. URL fragments select examples. There is no application server, persistent schema or deployment in this checkout.

## First-release design

The [agreed design](design.md) defines the implementation target. Its [runtime diagram](design.md#running-space) and [logical relationships](design.md#logical-relationships) describe the design. The first implementation task owns the C4 views and data model based on working code.

| Part | Responsibility in the design | Technology |
|---|---|---|
| Host browser | Display one active document, edit Markdown, show search results, changes and Chat | React, Vite, CodeMirror 6 |
| VM service | Serve the UI, validate workspace and window actions, supervise assignments | Node.js, TypeScript, HTTP and WebSocket |
| Workspace | Keep files, settings, conversations and undoable versions portable | Markdown, original attachments, Git CLI |
| Search worker | Rebuild derived note, task and message records without blocking the service | Worker thread, in-memory SQLite |
| Custom views | Render live data and expose actions through the host | Sandboxed frames, JavaScript, local SDK |
| Optional Codex process | Read sources and request changes for a specific assignment | App Server over stdio, private MCP tools |

## Where to look

- [Decisions](decisions.md) explains the constraints behind the design.
- [Data ownership](design.md#data-ownership) defines what survives a copy, clone or index rebuild.
- [Shared actions](design.md#space-api-and-visible-results) and [recovery](design.md#saving-and-recovery) connect a request to its committed result, undo state and visible history.
- [View isolation](design.md#view-runtime-and-space-api) and [agent access](design.md#agent-file-access) define who can act and which decisions stay with the user.
- [Build checks](design.md#checks-for-the-first-working-build) list interruption cases that require a working service.
