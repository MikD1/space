# Private Codex tools

Space starts a stdio MCP bridge inside each App Server process namespace. The bridge has one Unix socket, specific to an attempt. A tool request cannot grant itself access to another attempt, window or workspace.

The App Server runs with CLI approval prompts disabled. Its process configuration explicitly enables and approves calls to `space` and `run_script` only. Both are advertised on the first turn. Space checks the active attempt and handles user confirmations. This configuration ends with the child process.

## Space

Use tool `space` with `action`, `argsJson` (an encoded JSON object), and a stable `op` for each mutation. Use 1–96 letters, digits, hyphens or underscores for the operation ID. Set `requested` for edits the user explicitly requested. Unclassified changes initially show their diff. A repeated operation with a different payload fails.

Call `actions` with `{}` to discover the [catalog](../../shared/api.ts). The model cannot confirm a deletion, write tab snapshots or manage assignments. Use `inspect` to see the current window and custom actions. A `command` or `invokeView` carries the observed revision. A custom invocation needs the exact instance, name and arguments. Only the browser can acknowledge a command. Reinspect before reconsidering a failed request.

| Additional action | Arguments and effect |
|---|---|
| ask | `question` pauses the turn for a user answer |
| pin | `path` sets the note destination in the original conversation. Pass null to unpin |
| transcript | `conversation` retrieves messages, IDs, quotes and pin |
| enumerate | `folder` and optional `cursor` walk the live folder in pages of 200 with revisions and completion flags. Pass back the complete next cursor. Restart if the inventory changes |
| processed | `path` and `rev` mark an observed input complete for this assignment |
| document | `path`, `base`, optional one-based PDF `page` and text `cursor` return up to 16,000 UTF-16 units. Scanned pages may have no extractable text |
| batch | `items` contains up to 100 operations with `action`, object `args`, and individual `op` and `requested` values. Check every result. An interrupted batch retains completed changes |
| patch | `base` is the current file revision or `absent`. `patch` contains one Codex-format Add, Update or Delete File block. Use a batch for several files. Include exact, unique context for each update |

For example, the following patch changes one line in a note. A conflicting revision requires a fresh read.

```diff
*** Begin Patch
*** Update File: Plan.md
@@
 ## Travel
-By car
+By train
*** End Patch
```

## Analysis

The `run_script` tool accepts Bash source in `script`. The process can inspect ordinary materials under `/workspace`, read the example code and [SDK](../../sdk/README.md) at `/sdk` and prepare data under `/scratch` for the current attempt. It has no network. Use the Space tool to apply edits. See [process limits](../operations/README.md#codex-in-the-vm).
