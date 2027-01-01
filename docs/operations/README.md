# Operations

## Environments

| Environment | Current status | How to use it |
|---|---|---|
| Browser prototype | Available offline | Open [mockup.html](../product/mockup.html) directly. Use `Reset demo` to restore the example. |
| Personal Linux VM | Local service | See [setup](../../README.md#run-locally). |
| Hosted or production environment | Not configured | No remote deployment, CI pipeline or managed backups are configured. |

## Deploy and verify

Use the pinned Node version in `.node-version`, Git 2.53.0 and the lockfile. Install dependencies and build in the application checkout. Run `npm start -- /absolute/path/to/notes` there. Set `PORT` to change 4317. Forward the same port on 127.0.0.1. Open that address in the host browser. Keep the terminal running. After typing, check the Markdown file on disk. Switch to **Read note** to finish the edit. Verify the resulting version in **Change history** and by running `git -C /absolute/path/to/notes log -2 --oneline`. Stop with Ctrl+C and restart with the same argument. Use a fresh browser load when changing roots.

Run only one service per workspace. Use a trusted folder dedicated to your notes. Starting Space initializes Git if needed and records eligible files on the local branch. Changes by other programs can also enter Git automatically. Check ignore rules, secrets and backups first. Leave synchronization and branch changes until Space has stopped.

Space reserves the root [`Incoming/`](../product/workspace.md#temporary-files-in-incoming) directory for temporary copies. It adds `/Incoming/` to `.git/info/exclude` before baseline capture and independently skips that subtree when recording changes. Check for [conflicts](#incoming-conflicts-and-recovery) before use. **Files** shows the folder with a **Temporary** label once it contains a file at any depth. A nested folder such as `Events/Incoming/` remains ordinary.

For an offline check, open an empty disposable workspace and another with existing notes. Verify that **New note** and **Open note** appear on the start page, existing material stays intact and Space creates no personal instructions or skills. After building, run `node --test test/setup.test.ts` to check [a user request in Chat](../product/skills.md#plan-a-workflow-in-chat), consent and undo with a substitute driver.

### Offline PDF reader

Deploy the complete `dist/` directory after a build. The reader and worker in `dist/assets/` use the matching character maps, standard fonts and JavaScript image decoders [packaged locally](../../scripts/build-pdf.ts) in `dist/pdfjs/`. No CDN or browser PDF extension is needed. Keep the workspace outside `dist/`.

To verify a deployment, open a local two-page PDF without internet access. Check text selection, zoom and a [page link](../product/notes.md#attachments-and-images). If documents fail after an update, rebuild with the locked dependencies, replace the whole bundle and reload. Check the [file limits](../product/workspace.md#read-files) and try an unencrypted PDF.

When upgrading PDF.js, rebuild and run `node --test test/pdf-reader.test.ts test/api.test.ts`. Check the packaged filenames and the worker messages that [the reader](../../client/pdf-reader.tsx) uses to detect missing or oversized scans. A page can finish rendering after an image fails to decode.

## Configuration and secrets

Space runs with [one workspace per instance](../architecture/design.md#one-workspace-per-instance).

- Select one existing writable folder accessible inside the VM. For development, use a disposable directory separate from the source checkout. A mistyped path must fail at startup.
- Forward the service port to host loopback only. The browser uses that address for both the UI and the API. Keep the raw workspace outside the static asset directory.
- Local editing, search, views and history work without the internet while the VM is reachable. Optional [Codex sign-in](../architecture/design.md#connection-and-account) belongs to the VM account. Keep credentials outside the workspace, diagnostics and repository. Opening a workspace or typing a search must never start model work.
- Workspace instructions, skills, Chat transcripts, quotations and the paths and operation details in commit messages travel in Git history. Anyone able to read a synchronized repository can read them. The user controls remotes and synchronization.

## Backups and restore

Space blocks moves and ordinary deletions if any file exceeds 256 MiB or Git exclusions would prevent restoring the path. **Undo** and **Redo** for whole-file creation and replacement stream the saved versions directly from Git, including larger files. Allow space for the new version, Git objects and temporary files during installation. Keep a backup before cleanup.

Include `.space/attachments/` in backups and allow Git to track new [note images](../product/notes.md#attachments-and-images). After restoring, open a note with a pasted image and check that it renders.

Finish editing each note and CSV by switching to another tab. Resolve warnings, stop the service cleanly and check that the last edits reached Git.

- A [complete backup](../architecture/design.md#portable-markdown-workspace) copies the whole folder including `.space/`, `.git/` and `Incoming/`. It preserves local tabs, pending output, temporary files and processing records. Keep originals separately. A restored file can have a new identity even with identical bytes. Check it again before cleanup.
- A Git clone carries committed versions, settings, conversations and saved selections. It omits temporary inputs and local progress. Space creates an empty Incoming folder on first launch. Preserve the complete branch and its commit messages for undo, change cards and duplicate request detection.

Reopen a copy at a different path. Check a note link, a saved view, a citation, a previous version and Undo. For a folder copy, check tabs and temporary files too. The search index is disposable. A new VM needs its own Codex login for new requests.

## Monitoring and recovery

Check startup errors in the VM terminal and recovery warnings in the window. Space reads Git history in batches and reduces their size for large commits. A single commit that produces more than 256 MiB of log output, including its message and list of changed paths, exceeds the service limit. An inaccessible or missing folder stops startup. A stale revision requires comparing your draft with disk. Keep the window open until the service acknowledges a save.

When writes are blocked, stop Space, preserve a complete copy and inspect `git status`, `git diff --cached` and `git check-ignore -v --no-index -- path/to/file` for the affected path in the workspace. Resolve conflicts or finish your own staged work. Allow tracking of the affected files, including settings, transcripts and unfinished assignments when needed. Restart to reconcile the branch and pending operations. If the warning persists, keep editing disabled and preserve the backup for manual reconciliation.

When a draft conflicts, compare the two versions in the open window. Copy text you need from each before choosing which to keep. To recover an earlier version, open **Change history**, select a note and expand the matching entry. Choose **Previous version** or **Saved version**, then **Compare with current**. Use **Restore version** to replace the entire note or **Undo** to reverse one action. A **Kept** entry indicates that Space could not locate the old change safely. Recover the desired passage manually from **Previous version**.

If tab restoration fails, stop Space and back up `.space/tabs.json`. Check `file:<path>` entries, `blank`, `history` and `view:<id>` targets such as `view:tasks` and the active position. A missing file starts with no tabs. The [side panels](../product/workspace.md#interface-guidelines) use browser storage. A different browser profile, host, port or workspace path starts with its own preferences. Unsent text, selections and navigation stacks live in browser memory only.

A pending note or CSV edit leaves the updated file on disk and a recovery record in `.space/pending/draft-<path digest>.json`. A `draft.json` file can remain during replacement. On restart Space recovers Git first, then checks these files and records outstanding versions. For a delayed version, keep the file and recovery records together, resolve any Git warning and retry. If outside edits conflict, back up both the live file and all pending records before manual reconciliation.

The [local journal](../architecture/data-model.md) at `.space/pending/write.json` records a pending publication. Recovery reconciles the Git index for a published commit or rolls back matching partial writes for an unpublished commit. For whole files it checks which paths Space created or replaced. Another file at the same path can cause a recovery conflict even with identical bytes. A `historyOnly` entry publishes already saved bytes. Leave the live file untouched in that case.

If the branch or files have diverged, compare both versions and the journal in your backup. Keep intervening edits separately. With the service stopped and the branch unchanged, use the journal to identify the expected tree. A published candidate needs its resulting version. An unpublished candidate needs the original version. Restore only the affected path after comparison, restart and verify the warning clears before merging the outside edits back. Never reset a branch or discard a journal to recover an individual change.

### Incoming conflicts and recovery

Space disables cleanup if `Incoming` is tracked, staged, occupied by a file or link, or its exclusion is ineffective. Stop Space and back up the directory. Inspect `git ls-files -- Incoming`, `git ls-tree HEAD -- Incoming`, `git status` and `git check-ignore -v --no-index -- Incoming/`. Preserve existing material under an ordinary path and resolve any conflicting Git rules before using the root directory for temporary copies. Space does no migration or history rewrite. Previously committed files still travel with the repository. No other ignored folder qualifies for cleanup.

An unfinished assignment keeps processed revisions, pending saves and cleanup receipts in `.space/pending/incoming-<id>.json`. Keep that file with its workspace. A Git clone lacks this evidence. Use **Retry** on the same assignment in the original workspace to reconcile an interruption. If a replacement has appeared at the same path, check and process it separately.

If Space keeps inputs during cleanup, check for unfinished saves, open drafts and changes to the saved files on disk or in Git. For a shared result such as a PDF, keep all its scans together until the result is verified. Only inputs covered by the latest applied save at that destination qualify. Rebuild the result if needed and check it before requesting cleanup again.

If Space reports an interrupted cleanup, stop the service and preserve a full backup including any `.space/pending/cleanup-<token>` file. This is a file held during deletion. Check the matching claim in the assignment’s local record and compare the held file, the current path and your separate original. Preserve both versions if the path is occupied. Recovery can return a held file to an empty slot. Never overwrite a replacement or delete pending records to clear a warning. A completed cleanup has no Undo.

## Search and saved tasks

Search runs locally in the VM. The index excludes the root `Incoming/` directory. While Space is indexing, partial counts can change. If a path is skipped, check its permissions and UTF-8 encoding, then use **Retry**. The worker rebuilds its in-memory database from files after restart. No index file needs backing up. Keep notes, CSV files, `*.view.md` settings and any `.space/chats/` transcripts. A skipped CSV can leave [record search](../product/search.md#find-a-csv-record) and file link checks incomplete. Check the [table limits](../product/workspace.md#edit-csv-files) before relying on an empty result.

The browser supplies its time zone. Check the browser clock and time zone if **Today** and **Tomorrow** give unexpected results. Changing the VM time zone leaves stored calendar dates intact.

## Custom views

The build produces `dist/frame.html` with the [local SDK](../../sdk/README.md). Keep the matching `sdk/` directory with the service. It supplies the built-in Tasks and Knowledge Graph code on every open, including saved variants. Replace the service and SDK together when updating Space. Back up `.space/views/<id>/` even if there are no `*.view.md` files. Its `view.md` holds the name, icon, original settings and API version. Check **Views** after restoring the workspace. Listing entries reads metadata only.

Opening, restoring or refreshing a view runs the current code automatically. It can [list and read ordinary files](../../sdk/README.md#files-in-a-folder) immediately, including raw bytes in unfamiliar formats. Dedicated controls can display a shared image or open a known attachment. Review unfamiliar code before opening it. Each write needs a trusted user action or a specific Codex invocation. Space checks the action and arguments but cannot verify that a label describes them honestly.

[CSV files](../product/workspace.md#edit-csv-files) need no import or database. Keep their original paths in backups. After restoring, check a saved view against its source. For tables that fail to load, check UTF-8 encoding, quoting, row width and the limits of 1 MiB, 1,000 columns and 100,000 fields including the header.

For a missing or incompatible implementation, inspect the settings and open the source note from the affected tab. For a built-in view, restore the matching installation. For a custom view, restore the four implementation files together from a backup or Git with Space stopped, or undo the relevant change in **Change history**. Check other variants after the repair.

## Codex in the VM

The offline fixture needs bubblewrap at `/usr/bin/bwrap` with `--ro-bind-fd` and `--disable-userns` (tested with 0.11.1), Bash, util-linux including `prlimit`, Python 3 and ripgrep. Use Linux with unprivileged user namespaces enabled. For real accounts add the native Codex CLI 0.177.1 binary on PATH. The service checks its isolated process before accepting work. Running the service inside an additional sandbox can prevent creation of the user namespaces needed even by the offline fixture. Run directly in the VM if this occurs. Keep the installation, login directory and workspace separate.

1. Check `codex --version`. Use the same VM account for login and Space. Sign in with ChatGPT through `codex login --device-auth` and check `codex login status`. Use Codex file credential storage in `$CODEX_HOME` or `~/.codex`. Keep `auth.json` private. Keyring-only and API-key sessions are unsupported.
2. Run Space and open **Chat** or **Settings** in Files. Read the access notice and choose **Connect Codex**. Connecting loads a catalog of available models and reasoning levels. The first request sends your prompt, relevant context and tool results to the model. The overlay offers **Connect and ask**. Search text stays local until you ask.
3. For an expired login, sign in again outside Space and reconnect. The CLI sees its login read-only. For connection or usage errors, check connectivity or wait for the account limit to reset. When isolation fails, check `bwrap --version` and the VM namespace policy. Keep manual features available without weakening isolation.

[Saved choices](../product/codex.md#choose-a-model) travel in Git with the workspace defaults in `.space/settings.json` and individual conversations in `.space/chats/`. After moving a workspace or changing accounts, refresh the model list in Settings. If a saved choice is unavailable, choose a supported pair or reset the preference. A catalog entry alone cannot verify account access to a model.

Keep [`guidance/instructions.md`](../../guidance/instructions.md) and `sdk/` with the matching service in the installation. Each attempt receives the core, any `.space/instructions.md` preferences and a [catalog of workspace skills](../product/skills.md#what-codex-receives). Codex reads relevant skills and SDK material as needed. Space configures [private tools](../architecture/tools.md) for its own CLI process. No global Codex configuration is needed.

For Code Mode, keep the executable `codex-code-mode-host` from the same package next to the native CLI. Without this file Space starts with direct tools. Live web search uses the model service. A command reporting no network is expected. Check the search status and the source link in the answer. Image generation availability depends on the account and model.

Scripts and terminal commands see workspace materials read-only. Each command has 30 seconds, 512 KiB per output stream and 256 MiB per file **written**, including across polls. Up to four terminal sessions can be pending. For large inputs, stream the file in a script or use `read` with `as: "bytes"` and continue at the next offset with the same revision. These command limits do not cap input size, file count or aggregate input bytes. PDF text extraction runs locally. No OCR is included.

Allow temporary disk space outside the workspace for each attempt’s `/scratch/`, a verified copy of each result being saved and private image previews. Commands in one attempt share scratch. Only the main agent can ask Space to save a result. **Retry** starts with fresh scratch and checks committed changes before rebuilding missing results.

Codex can inspect originals or script previews. Images it views reach the model. The CLI, model, available memory and disk constrain what can be displayed. For a rejected image try a smaller preview or compatible format. [Browser preview limits](../product/workspace.md#read-files) and the [download limit](#public-attachment-downloads) apply separately.

The service continues accepted work, including deletions, after the browser closes. Return to Chat or Search Space to answer questions. Use [Change history](../product/history.md) to undo ordinary deletions. [Incoming cleanup](#incoming-conflicts-and-recovery) is permanent. **Stop Codex** cancels future actions. After service interruption inspect the card and choose **Retry** after connecting. Keep `.space/pending/job-<id>.json` for partial output and one-off recovery. A clone carries transcripts, unfinished assignments in `.space/assignments/` and results in Git. Retrying an interrupted one-off request requires the original copy.

### GitHub through Codex

GitHub is optional. Configure the [hosted GitHub MCP server](https://github.com/github/github-mcp-server/blob/main/docs/installation-guides/install-codex.md) for the account running Space. All workspaces started with these settings share the same access.

1. On GitHub, create a [fine-grained personal access token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens) for the intended owner and repositories. Grant **Contents** read-only and set an expiration. Keep the token outside the workspace, shell history, command arguments, chat and logs.
2. In the user's `$CODEX_HOME/config.toml` (normally `~/.codex/config.toml`), add or edit the single `github` entry. Use the exact [read-only URL](https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md#optional-headers). This also selects read-only access for ordinary Codex sessions using the entry.

```toml
[mcp_servers.github]
url = "https://api.githubcopilot.com/mcp/readonly"
bearer_token_env_var = "GITHUB_PAT_TOKEN"
```

3. Give the named variable to the process starting Space. For a one-time Bash session in the VM, run the following from the installation directory. The prompt hides the token. Replace the example path with your workspace.

```bash
(
  read -rsp 'GitHub token: ' GITHUB_PAT_TOKEN && printf '\n' || exit 1
  export GITHUB_PAT_TOKEN
  npm start -- /absolute/path/to/notes
)
```

If the service already receives the variable, start as usual. Setting a variable in another terminal does not update a running service. Restart after changing the token. Space stores no copy.

**Check access.** In a trusted workspace, connect Codex and [ask about a repository](../product/codex.md#research-a-github-project) you selected. Look for **Reading GitHub** and verify a linked commit. A Codex login alone cannot confirm repository access. If the lookup fails, check the service environment, entry name and URL, token expiry, granted repositories and any required organization approval.

**Configuration limits.** Use a regular UTF-8 file owned by the VM account, with no symlinks or hard links, up to 1 MiB outside the workspace. Space reads only the user-level entry. It accepts the two fields above and optional `enabled`, `enabled_tools` and `disabled_tools`. Additional GitHub settings, missing credentials or an invalid configuration leave GitHub unavailable. Other Codex work remains available. See [supported reads](../architecture/tools.md#github-repository-reads).

**Disconnect.** Stop active requests first. Remove the entry or set `enabled = false` in it. The next attempt checks the file again. To revoke the token for all clients, delete it on GitHub. A workspace copy carries any saved research, without the connection.

### Public attachment downloads

[Saving a web attachment](../architecture/tools.md#saving-a-web-attachment) requires outbound DNS and direct HTTPS from the Node.js service. No additional account or API key is needed. The host sees the request path, query and service IP address. Space asks Codex to exclude private data from URLs. It cannot recognize every secret.

The [download client](../../server/download-attachment.ts) checks IPv4 DNS answers and connects to one checked address with TLS verification for the original hostname. It rejects local interfaces, private and special addresses, IP literals, credentials, nonstandard ports and redirects. It sends no cookies or authorization headers. A firewall can further restrict outbound traffic from the VM.

The service allows four downloads at once. Each has 15 seconds and 20 MiB for a nonempty response without HTTP compression. ZIP and other archives keep their original bytes. Space [checks](../../server/attachments.ts) for common HTML error pages, image format mismatches, missing PDF headers and invalid Markdown text. It does not scan for malware or verify every file format. Treat downloads as untrusted. Terminal commands remain offline.

## Release checks

The reference VM runs Ubuntu 26.04 LTS on arm64 with 8 virtual CPUs and 7.7 GiB of RAM. Use the [root setup](../../README.md#run-locally) with `npm ci`, Playwright Chromium and the isolation dependencies above. The default `bk check && npm test && npm run build` includes the release journeys. It uses no existing login. The native CLI tests use a local provider in an isolated network namespace to check the advertised search mode, image viewing, Code Mode and delegated calls. The [GitHub tests](../../test/github-native.test.ts) use a local MCP server and synthetic tokens for repository reads and rejected access. A missing CLI skips the native checks. A missing Code Mode host skips its test.

- `npm run test:release` rebuilds the app and runs the packaged journeys sequentially. In the VM, a TCP relay forwards HTTP and WebSocket traffic. The harness blocks remote page assets. A fixture supplies model events and tool requests. The crash cases send SIGKILL only to a child service using generated files.
- `node test/bench.ts` measures HTTP search from a cold start through 1,000 external replacements. It generates 3,000 notes and 2,000 transcripts. The resident high water mark includes the worker and excludes Chromium and short-lived Git processes.
- `SPACE_LIVE_CODEX=1 npm run test:live` requires explicit permission for an authenticated request and a signed-in test VM. It sends a single one-off request using a random marker in a disposable note. It requires a private tool read, a streamed marker, an acknowledged interrupt and a fresh account connection. The runner removes its workspace. If the turn ends before interruption, the check fails. Check login, CLI version, isolation and network before a newly authorized run.
- `SPACE_LIVE_CODEX=1 npm run test:live -- --web` requires separate permission for one authenticated search. It asks for the latest Node.js Current release in an empty workspace and checks for a search attempt, a Markdown link to an official release post and no edits. CLI 0.177.1 can report the same search event on failure. Verify page access and freshness separately.

The [release report](../../backlog/vwht-release.md#outcome) covers one VM. Use the following procedures to extend coverage to a separate host browser or another VM.

### Host browser

Use a dedicated, empty Chromium profile on the host. For example, on a Linux host run the following in separate terminals, substituting the VM SSH alias for `space-vm`. Keep both endpoints on loopback. Skip the `-L` option if the VM already forwards 14317 to the same host port.

```sh
chromium --headless --user-data-dir="$(mktemp -d)" --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:14317:127.0.0.1:14317 -R 127.0.0.1:19222:127.0.0.1:9222 space-vm
```

In the VM run `SPACE_HOST_CDP=http://127.0.0.1:19222 npm run test:release`. This uses a fresh browser context for each launch and reserves port 14317 for the temporary Space service. Stop the tunnel and dedicated browser when finished. Do not expose the debugging port to other users or use a personal browser session.

### Fresh VM transfer

After building in both installations, use `SPACE_COPY_EXPORT=/tmp/space-transfer node --test test/release-copy.test.ts` to generate a test workspace and manifest in a new directory. Transfer that whole directory, including hidden files and Git objects, to another path on the fresh VM. Use only a trusted fixture from this run. The manifest checks file integrity and carries no proof of origin.

Run `SPACE_COPY_IMPORT=/tmp/relocated-space node --test test/release-copy.test.ts` there with the actual absolute path. This stages new temporary copies for the folder and clone checks. Set `SPACE_HOST_CDP` as above to include the host browser. Keep all transfer and CDP variables unset for routine tests.
