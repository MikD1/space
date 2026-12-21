# Architecture

The VM serves the bundled browser app and a single workspace on a loopback port. [C4 views](c4/README.md) show the running components. The [design](design.md) defines the full v1 scope. The [prototype](../product/mockup.html) runs separately.

| Part | Responsibility | Technology |
|---|---|---|
| Host browser | Display files, hold drafts and acknowledge window commands | React, Vite, CodeMirror 6 |
| View runtime | Run one custom document per active view in an opaque frame | Sandbox, CSP, MessageChannel, [SDK](../../sdk/README.md) |
| VM service | Issue session and window references, serve updates and validate actions | Node.js, TypeScript, HTTP, WebSocket, Zod |
| Search worker | Parse notes and messages and answer local queries | Node.js worker thread, in-memory SQLite |
| Assignment service | Persist conversations, manage attempts and derive cards from receipts | Node.js, [App Server driver](../../server/codex.ts), private MCP |
| Script sandbox | Analyze input files with a read-only workspace and disposable scratch | Linux namespaces, bubblewrap |
| Workspace | Preserve current files, commit each edit and recover interrupted writes | Linux filesystem, Git CLI |

Each window reconciles a snapshot after connecting. The service validates actions against [shared schemas](../../shared/api.ts). The write section runs synchronously. An operation ID and an argument digest distinguish lost replies from new edits. An approval authorizes one deletion against specific revisions. [Change records](data-model.md) describe what succeeded. Git holds the bytes before and after the edit.

The browser keeps one draft per note and separate navigation stacks per tab. The [Markdown parser](../../shared/markdown.ts) supplies source positions to the editor, reader and [file operations](../../server/files.ts). Moves scan current Markdown files for exact references and prepare the rewrites before publication. Undo scans again to include later links. Only local tab targets and the active position survive a reload.

The [worker](../../server/worker.ts) rebuilds the index in batches. The browser refreshes active queries on index events. Each result includes a source revision, location and coverage information. The service rechecks the note and checkbox before applying a task action. Saved task variants hold filters, so each open reads live data.

The [view host](../../client/custom.tsx) creates a fresh frame on activation or code replacement. The [runtime](../../client/runtime.ts) captures browser input and consumes each qualifying event once. The host resolves a published name to validated arguments. A current assignment can request the same binding against the inspected window revision. Navigation closes the port and leaves serializable display state on the page. History previews render plain text.

## Codex

The [assignment service](../../server/assignments.ts) captures send-time context and starts one ephemeral thread per attempt. It retains pending questions when the originating window closes. [Private tools](../../server/tools.ts) use a separate socket per attempt. Their authority comes from the live service binding. Window commands also require the original, visible conversation or an overlay, current revision and browser acknowledgment. An unavailable window leaves data actions usable.

The service plans patches and moves through the same revision checks as manual edits. Group operations and batches keep one receipt per committed change. The user answers deletion prompts in Space. Stop revokes the attempt and any pending confirmation before interrupting the turn. Retry supplies completed operation IDs and current undo states. See the [tool reference](tools.md).

## Where to look

- [Decisions](decisions.md) explains the constraints behind the design.
- [Data ownership](design.md#data-ownership) defines what survives a copy, clone or index rebuild.
- [Shared actions](design.md#space-api-and-visible-results) and [recovery](design.md#saving-and-recovery) connect a request to its committed result, undo state and visible history.
- [View isolation](design.md#view-runtime-and-space-api) and [agent access](design.md#agent-file-access) define who can act and which decisions stay with the user.
- [Build checks](design.md#checks-for-the-first-working-build) list interruption cases that require a working service.
