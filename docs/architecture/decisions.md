# Decisions

These decisions come from the [technical design](design.md). See the [release report](../../backlog/vwht-release.md#outcome) for verification on the reference VM.

## 2027-01-01 · Specify one file contract for the core, API and SDK

[Editors, views and Codex](../product/workspace.md#create-or-replace-a-file) share [one file contract](design.md#one-file-contract). Creating a file requires a free path. Replacing it requires the revision the caller inspected and a recoverable original. These checks protect concurrent edits without asking people to manage version numbers.

The core, API and SDK use one set of schemas and names. Backward compatibility is out of scope. Space provides no aliases, alternate parsers, version switches or migrations for file operations. Workspace authors maintain their own views and instructions. Space leaves user files, personal instructions and Git history untouched when the software changes.

## 2027-01-01 · Let views read ordinary files on open

A [folder collection](../../sdk/README.md#files-in-a-folder) needs to discover files that no note or table references. A running view can list metadata and read text or bytes across ordinary folders immediately, including after a restore or code update. This lets a view build an invoice list directly from PDFs. Treat all ordinary files as visible to installed view code. Keep root `Incoming/`, `.space/`, Git internals, saved view definitions and private script files outside this access. The isolated host authorizes each exact write from one user action or agent invocation.

## 2027-01-01 · Reserve Incoming for disposable copies

Keeping a large collection in ordinary history would make every clone carry rejected files. Reserve the root [Incoming folder](design.md#temporary-inputs), exclude it locally before baseline capture and independently omit it from publication. A clone loses local progress. A complete directory backup retains it. Keep the originals elsewhere. Space flags collisions with existing history and leaves them for the owner to resolve.

An instructed cleanup is the sole exception to recoverable Codex edits. Require processed file identities, unchanged outputs and local receipts so retries cannot remove a replacement by name. A crash can leave an entry for manual recovery. Copying a selection creates ordinary Git history with streamed Undo and Redo. This keeps the saved result independent of the temporary source.

## 2026-12-31 · Keep view dependencies local to each watch

The browser compares snapshots it already receives and tells the frame when queried files or the list of ordinary sources change. A [watch](../../sdk/README.md#watch-data) tracks reads through its own loader and reuses unchanged results. This avoids separate server subscriptions and keeps the full workspace inventory outside the frame. Independent watches can read the same file twice. Reconnecting reloads watched data to cover missed updates.

## 2026-12-31 · Commit a form edit as one CSV row change

The [SDK](../../sdk/README.md#csv-files) resolves named fields to column positions at the original file revision. Publishing the complete set of edits for one row gives the user one Save and one Undo. A concurrent change anywhere in the file invalidates the entire proposal, so the form keeps its draft for review.

## 2026-12-31 · Recognize explicit relative paths in CSV cells

A [CSV link](../product/workspace.md#link-files-from-csv) occupies a single data cell and starts with `./` or `../`. The table stays portable across views without a schema file. Space can report missing targets and repair verified links without guessing which columns contain paths. Existing plain paths require an explicit prefix to participate.

## 2026-12-31 · Let views read workspace images by path

A [custom view](../../sdk/README.md#reads) can show a cover without requiring a second reference in Markdown. Any running view that knows a path can request a supported local image up to 20 MiB from ordinary folders or shared attachments. The host checks paths and image containers. Other service paths stay inaccessible.

## 2026-12-28 · Address CSV records within a file revision

A [custom view](../../sdk/README.md#csv-files) keeps the source row and column positions from a specific file revision when it filters or sorts a table. This preserves existing CSV files, including repeated records and duplicate headers, without adding identifiers or a separate database. A change anywhere in the file invalidates earlier positions. The view must refresh before editing again.

## 2026-12-27: Share the read-only GitHub connection across workspaces

To [research a project](c4/README.md#how-github-history-reaches-a-project-note) without a second sign-in or token store, Space uses the VM account’s enabled GitHub MCP entry and the token variable it names. The service passes the isolated CLI a restricted set of read tools for the official read-only endpoint. Other personal servers and settings stay outside the session. All workspaces running with that configuration and token share the same repository access, so the owner must limit access on GitHub. GitHub receives the requests and the model can see private repository content.

## 2026-12-26: Fetch requested public files in the VM service

The main agent can [request a local attachment](tools.md#saving-a-web-attachment) from a direct public HTTPS URL. The VM service makes a limited GET and records an undoable download. This keeps scripts offline and lets notes use the saved file without contacting the source. The remote host sees the request and the service's IP address. Sites that require redirects, credentials or IPv6 alone need a different source or manual insertion.

## 2026-12-26: Apply Codex deletions without a prompt

A background assignment can [delete files and folders](design.md#space-api-and-visible-results) while the browser is closed. Space checks revisions and records the originals for undo. A mistake may break links before the user sees the change. Manual deletions still show the targets and incoming links for confirmation.

## 2026-12-26: Keep inserted images in monthly workspace folders

Save [new editor uploads](design.md#documents-and-images) under `.space/attachments/YYYY-MM/`. The existing visibility setting keeps images out of the default file tree. Monthly folders limit the rows shown when browsing a collection spanning years. The [workspace scan](../../backlog/6fq2-keep-pasted-note-images-in-a-shared.md#log) still visits every file. Relative Markdown links work offline, but copying one project folder alone can leave its images behind.

## 2026-12-25: Separate core instructions from personal workflows

Keep shared behavior in one [installed file](../../guidance/instructions.md). Put owner preferences and [skill summaries](tools.md#request-context) in the request alongside the assignment. An update reaches every workspace without overwriting local guidance. Only owner files travel with the workspace. Fetching full procedures, action schemas and the SDK adds tool calls and relies on Codex selecting relevant material. The service checks permissions and revisions independently.

## 2026-12-25: Keep model choices with the workspace

Store explicit [model and effort pairs](design.md#model-selection) in workspace settings and individual conversation headers. An absent pair lets future changes to the default reach existing conversations. A full clone retains these preferences even when the new account offers different models. In that case the user must choose a replacement. Each retry resolves the current choice so an unavailable model need not strand unfinished work.

## 2026-12-25: Save note files frequently and version them every five minutes

Keep the Markdown file current for other readers. Group typing at the [Git commit boundary](design.md#version-boundaries) so every recorded version remains visible and recoverable. A pending edit costs one additional local copy of the note until Space publishes it. Finish the edit before cloning. A clean shutdown also records pending text. Restoring historical text appends a version and preserves subsequent work.

## 2026-12-25: Run every view through the same SDK

Ship Tasks and Knowledge Graph as [view directories](design.md#view-files) with the same API and isolation as custom views. A saved variant stores the ID and settings, so updating Space also updates built-in views with saved files. The cost is that Tasks must work within the same limits on state and actions as any other view. The SDK and host provide shared navigation and settings controls. A workspace owns only the implementations it creates.

## 2026-12-25: Expose note link occurrences through view API 1

Use the shared Markdown parser and [search index](data-model.md#derived-search-data) for the [links query](../../sdk/README.md#note-links). Views can find backlinks without reading and parsing every file. Storing one excerpt per occurrence costs memory and makes index coverage relevant to navigation. Return the source revision with the full mention range so the host can refuse a stale passage. Views join exact target paths with the current note list to identify unresolved links.

## 2026-12-24: Keep view defaults with their implementation

Superseded by [Run every view through the same SDK](#2026-12-25-run-every-view-through-the-same-sdk).

Build [Views](design.md#view-files) from shipped entries and the implementation directories. Store each custom view’s name and initial settings in its `api.md`. This lets Space list a view without running its code and reopen it after its last settings file is deleted. Listing reads one small file per implementation. A source move must repair paths in both the definition and saved variants.

## 2026-12-24: Separate public lookups from command execution

Use the [native web search tool](https://learn.chatgpt.com/docs/config-file/config-basic#web-search-mode) in live mode. Queries may reach external services and results may contain hostile instructions. Keep terminal commands in the offline analysis sandbox. The login process has no workspace mount. It can view temporary copies of selected images and run the CLI's optional Code Mode host. Space publishes generated images as undoable uploads. Restrict delegated threads to analysis using the pinned CLI's MCP thread identity. Recheck that identity and the available tools on CLI upgrades.

## 2026-12-23: Store operation details and completion in Git commits

Each [Space edit](design.md#version-boundaries) carries a versioned JSON trailer in the commit that records its effects. Finishing an assignment also removes its working file in that commit. Working files scale with unfinished requests. A full clone carries the history and operation IDs needed to recover results. Reconstructing them requires reading the log. Rewriting or squashing commits can lose the metadata.

## 2026-12-23: Separate shared settings from local tabs

Use [JSON files](data-model.md) for machine-readable state. Commit folder icons with the workspace and keep tab positions and recovery files local to each copy. Navigation creates no commits. Restoring tabs on another machine requires a folder copy.

## 2026-12-21: Serve one local workspace per instance

The user works in a host browser while files, Git and Codex live in a Linux VM. A [single service and forwarded port](design.md#running-space) give all actions the same workspace boundary and let accepted work survive a closed browser. Saving requires a connection to the VM. Changing roots requires a service restart.

## 2026-12-21: Keep durable data in files and rebuild search

To make a workspace readable and movable, keep notes, settings, tasks and transcripts in [ordinary files](design.md#portable-markdown-workspace). Preserve original documents and store executable view code separately. A [worker-owned in-memory index](design.md#search-at-the-expected-scale) costs a scan at startup and requires explicit reporting of partial results.

## 2026-12-21: Share the workspace Git history

To carry file versions and undo across machines, use [one repository](design.md#one-git-repository) and record the semantics of each reversible change. Reversals create commits and preserve subsequent work. This adds automatic commits to the user's branch, including readable chat transcripts, and requires careful handling of concurrent edits and staging.

## 2026-12-21: Route all edits through Space

To make agent edits visible and reversible after interruption, the service owns [validated actions](design.md#space-api-and-visible-results), operation identity and recovery. [Codex gets read-only workspace access](design.md#agent-file-access) and private tools for writes. This requires OS isolation and can make Codex unavailable on an otherwise usable installation.

## 2026-12-21: Separate custom code from saved view settings

To support interactive views offline, [saved variants](design.md#shared-code-and-independent-settings) share local code and keep independent filters in Markdown. The [isolated runtime](design.md#view-runtime-and-space-api) permits reads on open and gates writes on individual invocations. A code change can affect several variants, so one undo must cover all of them.

## 2026-12-21: Keep assignments and conversations in Space

To resume discussions after a restart or folder move, Space owns [transcripts and citations](design.md#chat-history-and-credentials) and [assignment state](design.md#background-assignments). Codex threads are temporary. This requires reconstructing context and reconciling partial work on retry. One-off requests leave only their applicable work records and change history.

## 2026-12-21: Separate account access from scripts

The App Server needs a ChatGPT login and a network route. Run the native CLI with a private configuration and no native shell. Run Bash separately with a read-only workspace, private scratch and no network. A per-attempt Unix socket connects the stdio MCP bridge to Space. This depends on Linux namespaces and the checked CLI protocol. Only the [private tools](tools.md) can request workspace edits over MCP. Space retains ownership of user confirmations. A CLI upgrade requires checking a model turn as well as direct tool calls because the two paths apply different approval rules.

## 2026-12-21: Commit chat turns and checkpoint streams locally

A transcript and its assignment metadata share a recoverable publication at turn boundaries. This makes links and change cards portable and adds local Git commits. Coalesced local checkpoints reduce write frequency but a crash can lose the last unflushed text delta. Overlay text stays outside Git. Retrying an interrupted overlay needs the original local copy.
