# Operations

## Environments

| Environment | Current status | How to use it |
|---|---|---|
| Browser prototype | Available offline | Open [mockup.html](../product/mockup.html) directly. Use `Reset demo` to restore the example. |
| Personal Linux VM | Service specified in the [design](../architecture/design.md#running-space) | The repository has no service build or installer yet. |
| Hosted or production environment | Outside the first release | No remote deployment, CI pipeline or managed backups are configured. |

## Deploy and verify

There is no service to deploy today. The [first task](../../backlog/3vgy-workspace.md) supplies the reproducible local build, start, stop and test commands. The [release task](../../backlog/vwht-release.md) verifies a clean installation, recovery and restart from the host browser. Keep the commands here in sync with the working build.

## Configuration and secrets

The following constraints apply to the [first release](../architecture/design.md#first-version-scope-and-constraints).

- Select one existing writable folder accessible inside the VM. For development, use a disposable directory separate from the source checkout. A mistyped path must fail at startup.
- Forward the service port to host loopback only. The browser uses that address for both the UI and the API. Keep the raw workspace outside the static asset directory.
- Local editing, search, views and history work without the internet while the VM is reachable. Optional [Codex sign-in](../architecture/design.md#connection-and-account) belongs to the VM account. Keep credentials outside the workspace, diagnostics and repository. Opening a workspace or typing a search must never start model work.
- Chat transcripts and quoted material travel in Git history. Anyone able to read a synchronized repository can read them. The user controls remotes and synchronization.

## Backups and restore

The prototype stores no durable work. For a service workspace, the [portability contract](../architecture/design.md#portable-markdown-workspace) calls for finishing pending writes, stopping the service and copying the complete folder including `.space` and `.git`. Reopen a copy at a different path. Check tabs, a note link, a saved view, a citation, a previous version and undo. A full clone carries committed history but omits local tab state. The search index is disposable. A new VM needs its own Codex login for new requests.

## Monitoring and recovery

No monitoring or service logs exist yet. The [write recovery protocol](../architecture/design.md#saving-and-recovery) and [interruption checks](../architecture/design.md#checks-for-the-first-working-build) specify the runbooks to verify. Preserve drafts in open tabs during disconnects. Preserve pending records and intervening edits during recovery. Reconcile operation IDs before retrying. Never reset a user's repository to recover a single edit.
