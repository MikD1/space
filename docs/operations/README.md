# Operations

## Environments

| Environment | Current status | How to use it |
|---|---|---|
| Browser prototype | Available offline | Open [mockup.html](../product/mockup.html) directly. Use `Reset demo` to restore the example. |
| Personal Linux VM | Local service | See [setup](../../README.md#run-locally). |
| Hosted or production environment | Outside the first release | No remote deployment, CI pipeline or managed backups are configured. |

## Deploy and verify

Use the pinned Node version in `.node-version`, Git 2.53.0 and the lockfile. Install dependencies and build in the application checkout. Run `npm start -- /absolute/path/to/notes` there. Set `PORT` to change 4317. Forward the same port on 127.0.0.1. Open that address in the host browser. Keep the terminal running. Verify a save by reopening the note and running `git -C /absolute/path/to/notes log -2 --oneline`. Stop with Ctrl+C and restart with the same argument. Use a fresh browser load when changing roots.

Run only one service per workspace. Use a trusted folder dedicated to your notes. Starting Space initializes Git if needed and records eligible files on the local branch. Changes by other programs can also enter Git automatically. Check ignore rules, secrets and backups first. Leave synchronization and branch changes until Space has stopped.

## Configuration and secrets

The following constraints apply to the [first release](../architecture/design.md#first-version-scope-and-constraints).

- Select one existing writable folder accessible inside the VM. For development, use a disposable directory separate from the source checkout. A mistyped path must fail at startup.
- Forward the service port to host loopback only. The browser uses that address for both the UI and the API. Keep the raw workspace outside the static asset directory.
- Local editing, search, views and history work without the internet while the VM is reachable. Optional [Codex sign-in](../architecture/design.md#connection-and-account) belongs to the VM account. Keep credentials outside the workspace, diagnostics and repository. Opening a workspace or typing a search must never start model work.
- Chat transcripts and quoted material travel in Git history. Anyone able to read a synchronized repository can read them. The user controls remotes and synchronization.

## Backups and restore

The prototype stores no durable work. For a service workspace, the [portability contract](../architecture/design.md#portable-markdown-workspace) calls for finishing pending writes, stopping the service and copying the complete folder including `.space` and `.git`. Reopen a copy at a different path. Check tabs, a note link, a saved view, a citation, a previous version and undo. A full clone carries committed history but omits local tab state. The search index is disposable. A new VM needs its own Codex login for new requests.

## Monitoring and recovery

Check startup errors in the VM terminal and recovery warnings in the window. An inaccessible or missing folder stops startup. A stale revision requires comparing your draft with disk. Keep the window open until the service acknowledges a save.

When writes are blocked, stop Space, preserve a complete copy and inspect `git status`, `git diff --cached` and `git check-ignore -v .space/changes/probe.md` in the workspace. Resolve conflicts or finish your own staged work. Allow tracking of change records and affected inputs. Restart to reconcile the branch and pending operations.

When a draft conflicts, compare the two versions in the open window. Copy text you need from each before choosing which to keep. To recover an earlier version, open **Change history**, select a note and expand the matching entry. Check **Compare with current** before undo. A **Kept** entry indicates that Space could not locate the old change safely. Recover the desired passage manually from **Previous version**.

If tab restoration fails, stop Space and back up `.space/tabs.md`. Check the target paths and active position. A missing file starts with no tabs. Session drafts, selections and navigation stacks live in browser memory only.

A journal in `.space/pending/` can indicate interrupted publication. Recovery checks whether its candidate commit is reachable, reconciles matching index entries or restores matching partial writes. If the branch or files have diverged, compare both versions and the journal in your backup before reconciling. Preserve intervening edits. Never reset a branch or discard a journal to recover an individual change.

## Search and saved tasks

Search runs locally in the VM. While Space is indexing, partial counts can change. If a path is skipped, check its permissions and UTF-8 encoding, then use **Retry**. The worker rebuilds its in-memory database from files after restart. No index file needs backing up. Keep the notes, `*.view.md` settings and any `.space/chats/` transcripts.

The browser supplies its time zone. Check the browser clock and time zone if **Today** and **Tomorrow** give unexpected results. Changing the VM time zone leaves stored calendar dates intact.

## Custom views

The build produces `dist/frame.html` with the [local SDK](../../sdk/README.md). Keep the installed `sdk/` folder for the two examples. A workspace supplies its own code under `.space/views/<id>/`. Opening or restoring a view runs the current code automatically. It can read ordinary notes and receive local images by reference. Review unfamiliar code before interacting with it. The runtime checks the input event and arguments but cannot verify that a label describes the action honestly.

For a missing or incompatible implementation, inspect the settings and open the source note from the affected tab. Restore the four implementation files together from a backup or Git with Space stopped, or undo the relevant change in **Change history**. Check other variants after the repair.

## Codex in the VM

Install native Codex CLI 0.177.1 on PATH, bubblewrap at `/usr/bin/bwrap`, Bash, util-linux including `prlimit`, Python 3 and ripgrep. Use Linux with unprivileged user namespaces enabled. The service checks its isolated process before accepting work. Keep the installation, login directory and workspace separate.

1. Check `codex --version`. Use the same VM account for login and Space. Sign in with ChatGPT through `codex login --device-auth` and check `codex login status`. Use Codex file credential storage in `$CODEX_HOME` or `~/.codex`. Keep `auth.json` private. Keyring-only and API-key sessions are unsupported.
2. Run Space and open **Chat**. Read the access notice and choose **Connect Codex**. The first request sends your prompt, relevant context and tool results to the model. The overlay offers **Connect and ask**. Search text stays local until you ask.
3. For an expired login, sign in again outside Space and reconnect. The CLI sees its login read-only. For connection or usage errors, check connectivity or wait for the account limit to reset. When isolation fails, check `bwrap --version` and the VM namespace policy. Keep manual features available without weakening isolation.

The working directory of a model script is a read-only view of workspace materials. Per-attempt scratch lives outside the workspace. Script limits are 30 seconds, 512 KiB per output stream and 256 MiB per file. PDF text extraction runs locally. No OCR is included.

Closing the browser leaves accepted work in the service. Return to the original Chat or Search Space for questions and confirmations. **Stop Codex** cancels future actions. After service interruption inspect the card and choose **Retry** after connecting. Retain the local pending directory for partial output and one-off recovery. A clone carries transcripts, completed changes and assignment metadata. It lacks unsent drafts, local stream checkpoints and the original one-off prompt.
