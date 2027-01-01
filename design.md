# Shared file operations in Space

Agreed technical design · [Product scope](product.md)

## Scope and constraints

The core owns file access and changes. The editor, built-in and custom views and main agent use the same operations on ordinary files. An agent can use an original in `Incoming/` or the output of an offline script as the source of a save. Only Space writes to the workspace.

### One supported contract

**Backward compatibility is out of scope.** Implement one contract across the core, API and SDK. Use one vocabulary and one set of schemas throughout the repository. Omit aliases for retired names, compatibility layers, alternative parsers, version switches and migrations.

All callers, built-in views, examples, tests, fixtures, error messages and agent guidance must use this contract. Write the code, comments, diagrams and documentation as if Space had always worked this way. Describe the behavior directly. Omit transition instructions, comparisons with earlier interfaces and historical explanations. The implementation is complete when a reader encounters only this model throughout the repository.

This rule governs software and documentation. It authorizes no deletion or rewriting of user files, personal instructions or Git history.

## One file contract

A file reference is `{path, rev}`. The path locates the file. The revision identifies what the caller saw. A first read needs only a path. Space returns a reference that the caller can reuse. Permissions come from the connection.

For example, someone can update a report while Codex is assembling a PDF. The path alone would still match. Checking the revision preserves the newer report and lets Codex explain the conflict. Creating a report only requires a free destination. People never have to choose version numbers.

| Action | Arguments | Behavior |
| --- | --- | --- |
| `files` | `folder`, optional `recursive`, `cursor` and agent `inventory` flag | List a page of metadata, skipped entries and a continuation. |
| `stat` | `path` | Get `{ref, size, mtimeMs}` without transferring contents. |
| `read` | `path`, optional `rev`, `as`, `offset` and `length` | Read text or bytes. Return the reference, size and next byte offset for a partial read. |
| `create` | `path, from` and `inputs` for a script result | Save at an unused ordinary destination. |
| `replace` | `path, rev, from` and `inputs` for a script result | Update that exact destination version at the same path. |
| `move` | `path, rev, to` | Move or rename and repair links as one change. |
| `delete` | `path, rev` | Apply the initiating caller's confirmation and recovery rules. |

`from` is a file reference, `{text}` or `{base64}`. A reference lets the service transfer bytes directly, leaving the source intact. Inline data must fit the transport limits.

When `from` points into `/scratch/`, the main agent must supply `inputs`, an array of source references captured before processing. Use an empty array for independently generated output. Reject `inputs` for every other source. For a direct copy the source reference itself identifies the dependency.

For example, the following calls omit the request envelope and its stable operation ID.

```js
// Keep an original.
const {ref: scan} = await stat({path: "Incoming/May/1.jpg"})
await create({path: "Reports/Scan.jpg", from: scan})

// After the script runs, keep its PDF. The scans were identified before the run.
const {ref: output} = await stat({path: "/scratch/May.pdf"})
await create({path: "Reports/May.pdf", from: output, inputs: scans})

// On a subsequent run, capture the destination before rebuilding.
const {ref: previous} = await stat({path: "Reports/May.pdf"})
// Run the script with the updated set of scans.
const {ref: updated} = await stat({path: "/scratch/May.pdf"})
await replace({...previous, from: updated, inputs: updatedScans})
```

## Access and ownership

| Material | Version checked by Space | Access |
| --- | --- | --- |
| Ordinary file | Content revision at a workspace-relative path | Editor, views and agent. Scripts have read-only access. |
| Root `Incoming/` file | Exact file identity, distinguishing even a replacement with identical bytes | User preview, agent processing and read-only scripts. Dedicated cleanup rules apply. |
| `/scratch/` file | Digest of the selected bytes within the active attempt | Commands share scratch. The main agent alone can request a save. |
| Shared attachments, guidance, saved views and view code | Path and content checks for each feature | Authorized reads and dedicated edits. No general write access. |
| Git internals and recovery records | Service-owned | No general file access. |

Workspace paths are relative to the root. A nested `Reports/Incoming/` is ordinary. Only the current agent attempt can resolve `/scratch/`. Reject other absolute paths, URLs, traversal and filesystem links. External downloads pass through the attachment service.

A view can use [ordinary files](shared/view-files.ts) for reads, copies and destinations. It can also request a shared image or open a known attachment through the host. Agents can use [authorized materials](docs/architecture/design.md#folder-visibility-and-search), including personal guidance, shared attachments and user material under `.space/Sources/`, as sources or dependencies. General creates and replacements always target ordinary files.

## Inside Space

```mermaid
flowchart TD
    U[Files and editors] --> API[Space actions]
    V[Isolated view] --> B[View bridge] --> API
    A[Main agent] --> M[Private tools] --> API
    M --> S[Offline scripts]
    S -->|write| T[Attempt scratch]
    S -->|read| I[Incoming and permitted files]
    API --> F[File access and revision checks]
    F -->|read| T
    F -->|read| I
    F -->|apply a change| G[Store and Git]
    G --> H[History and Undo]
    G --> R[Index and open views]
```

The [action catalog](shared/api.ts) defines the schemas. [Workspace](server/workspace.ts) owns the file operations and change plans. The editor, view bridge and private tools use the same access checks. [Store](server/store.ts) owns the folder, Git index checks, recovery journal and publication. [History](server/history.ts) reconstructs changes from commits.

- Resolve paths against the trusted root for the caller. Apply [directory and file checks](server/input-file.ts) independently to the source, dependencies, destination and both sides of a move. Recheck identity after reading.
- [Folder listing](server/file-list.ts) reads lightweight metadata. Page with a stable inventory cursor, restarting on changes. Agent inventory mode includes revisions, progress and unreadable entries. A view's root listing omits excluded names, counts and errors.
- Default `read` to UTF-8 text. Use `as: "bytes"` for Base64 ranges. Require the previous `rev` on continuation. Limit inline text to 32 MiB. Agent byte ranges default to 4 KiB. Read larger files incrementally. The SDK decodes bytes and iterates bounded pages. Browser previews and CSV table limits apply independently.
- Tasks and CSV rows refer to positions in a particular file version. `task`, `editCsv` and `patch` build change plans with the relevant format rules. Browser drafts support autosave, conflict recovery and five-minute Git versions.
- Whole-file replacement keeps the path even when a heading changes. A large CSV remains storable beyond the table editor's limits. Validate Markdown incrementally as UTF-8 without NUL so binary data named `.md` cannot break [link checks](server/files.ts). If links cannot be checked safely, identify the file and refuse the affected edit. Never rewrite a file from a preview prefix.

## Save a result

```mermaid
erDiagram
    ASSIGNMENT ||--o{ ATTEMPT : runs
    ATTEMPT ||--o{ SCRATCH_FILE : owns
    ASSIGNMENT ||--o{ SAVE_INTENT : tracks
    INPUT_VERSION }o--o{ SAVE_INTENT : supplies
    SAVE_INTENT o|--o| CHANGE : resolves
    CHANGE ||--|{ FILE_VERSION : records
    FILE_VERSION }o--|| FILE : belongs_to
```

1. **Identify the sources.** Before running the script, capture the inputs and any destination to replace. Space verifies declared dependencies. It cannot infer every file an arbitrary script read. Store input identities and progress in local [Incoming records](server/incoming.ts).
2. **Authorize the request.** Require the main thread and an active attempt for an agent write. Resolve scratch inside [privateTools](server/mcp.ts). Pass a scoped reader through [Assignments](server/assignments.ts) outside the JSON arguments, including for batch items. Check prior receipts before reopening any source. Record a pending local save for associated Incoming revisions.
3. **Prepare the bytes.** Open a regular single-link file with [openInput](server/input-file.ts). For scratch, stream into a service-owned temporary file outside both mounts while checking length, digest and source identity. Discard it on success, failure or cancellation. Use a pinned file descriptor for a direct copy. Recheck dependencies, destination, drafts and live authority after asynchronous work.
4. **Commit once.** Install a verified blob against absence or an expected revision. Preserve exact bytes with [git hash-object](https://git-scm.com/docs/git-hash-object) using `--no-filters`. Compare its result to the verified bytes. Preserve destination mode on replacement and create regular non-executable files. Track newly created paths separately for recovery. A stale input, occupied name on creation, disk error or unavailable Undo blocks the write.
5. **Notify callers.** Return `{change, rev}` for a save. Update the index, browser snapshots, watches and change cards from the committed paths. Batch items have independent results and share the assignment's history group. A later failure leaves completed changes visible and undoable.

A PDF can serve as both an input and the destination of a replacement. Require both references to agree. Check the original immediately before installation. Before advancing the branch, verify the installed result and recheck all other inputs. A conflict preserves the original or triggers journal recovery.

### Retry, cleanup and Undo

Bind each operation ID to the normalized action, destination, expected revision, source, dependencies and applicable assignment or invocation identity. Match results across attempts by digest in place of a temporary pathname. An exact replay returns the original change and current undo state even after scratch removal. Reject changed arguments for a committed ID. Stop revokes access. Retry checks completed operations before rebuilding missing results.

Local save records associate inputs with the destination, operation fingerprint and eventual change ID. Serialize updates with cleanup per assignment. Reconcile lost replies against Git. Keep temporary paths and input lists out of commit metadata. Use neutral operation IDs. Chat text travels with the repository.

A successful rebuild under a new operation ID resolves pending saves for the same assignment, destination and set of Incoming revisions, even if the PDF digest changes. For successive saves to one destination, verify the latest applied result. It covers only its declared input versions. Keep any earlier inputs it omits.

Cleanup requires a separate instruction, `requested: true` and matching processed revisions. Verify each associated output and declared shared result against its applied change, the working file and HEAD. Block cleanup on pending writes, incomplete evidence or an outstanding draft. If a shared PDF fails verification, keep all its scans. Independent successful sets remain eligible. Claim and recheck each input before removal. On recovery preserve replacements at the same path.

Undo and Redo stream whole-file blobs using the commit and its parent. Show sizes for large binaries without loading either version. Check identity across moves. Preserve later or ambiguous edits as `Kept`. Task, CSV and text edits support selective undo. Refuse mutations when Git exclusions, file size or other conditions prevent recovery.

## Callers

### Views and the editor

The [SDK](sdk/README.md) exposes file operations through `Space.files`. Its read methods and watch loaders use the same arguments and references as the core. Register file and folder dependencies in [view updates](client/view-updates.ts), including missing files. Invalidate affected reads after changes, Undo, Redo and reconnect. Discard stale pages instead of joining different revisions.

The [trusted host](client/bridge.ts) mediates reads for an isolated frame with no direct network or filesystem access. Enforce ordinary paths on both sides of the bridge, including `from`. Views can move and delete regular files. Reject the operation if a directory now occupies that path. The file browser and agent also support folder operations.

SDK write methods describe an exact named action. Publish it before enabling its control. A single trusted input event or one [agent invocation](server/http.ts) authorizes that instance, revision, name and arguments. Only the trusted host can confirm a manual deletion. View state is limited to 1 MiB. Publish a reference for a large file. Reject oversized inline data with an actionable error. Views have no private file staging area.

### Agent and installed guidance

The `space` tool exposes the common catalog through `actions`. A file's location changes its path and permissions. Its format changes which editing and inspection operations apply. Use `create` and `replace` for whole files, `patch` for targeted text edits and dedicated actions for record edits, document extraction, image preparation, downloads, processing progress and cleanup.

Only the main agent can change content. Delegated calls use an explicit read allowlist. Generated images undergo validation before creation. Pasted images and downloaded attachments use their designated destinations. Agent guidance and context tracing use the same operation names as the schemas.

## Acceptance checks

Use disposable workspaces and simulated agents. Report live checks separately.

- Copy identical bytes from an ordinary path, Incoming and scratch. Include an unfamiliar extension, a multi-page inventory, a large source and a substituted file. Check saved bytes, history, Undo and Redo after temporary data is gone.
- Build a PDF from two scans, then use it as an input to its own replacement. Change a scan or the destination mid-run. Exercise Stop, lost replies, different output on retry, partial success, cleanup refusal and recovery across restart.
- Read a personal skill and an attachment as Codex. Reject the same general reads by a view. Reject invalid Markdown and verify a neighboring note can move.
- Read a PDF from a restored view. Move a photo through Files, a view and Codex. Check Markdown and CSV links, refresh, attribution and one Undo. Exercise confirmation, stale actions, protected paths, links, delegated writes and attempts to reuse a different run's scratch.
- Verify the [single contract](#one-supported-contract) across the repository, including action discovery, editors, SDK, built-in views, recipes, sample data, tests and [installed instructions](guidance/instructions.md). Check the README, product guides, [agent skills](docs/product/skills.md), [tools](docs/architecture/tools.md), architecture, data model, decisions and operations. Generate the architecture diagrams from LikeC4.
- Run `bk check && npm test && npm run build` from the repository root.
