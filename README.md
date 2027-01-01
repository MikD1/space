# Space

Space is a personal Markdown workspace for writing notes, finding past decisions and managing daily tasks. [Find CSV records](docs/product/search.md), follow file links and [edit tables](docs/product/workspace.md#edit-csv-files) directly or through a custom view. Read [PDFs, images and text files](docs/product/workspace.md#read-files) alongside your notes. Your folder holds the files and their Git history. Reading, writing, search, tasks, [Knowledge Graph](docs/product/views.md#knowledge-graph), other views and undo work offline while the local service is running.

The [release report](backlog/vwht-release.md#outcome) records the five user journeys, recovery tests and a signed-in Codex check on one Linux VM. A separate host browser and a fresh VM remain unverified.

## How Codex works in Space

You choose the folders, note formats and routines. Start writing offline or [ask Codex in Chat](docs/product/skills.md#plan-a-workflow-in-chat) to help you organize your workspace.

Use **Chat** for a discussion or **Ask Codex** in **Search Space** for a one-off request. Try “Sort the receipts in Inbox by year. Ask about undated ones.” Space repairs links after moves. Codex can delete files and folders without confirmation. Use [Change history](docs/product/history.md) to review or undo its edits.

Ask Codex to [make a gallery that follows a folder](docs/product/views.md#follow-files-in-a-folder). Add a photo to that folder and the open gallery updates automatically.

For a collection you want to sort through first, put temporary copies in [`Incoming/`](docs/product/workspace.md#temporary-files-in-incoming) at the workspace root. Ask Codex to [choose photos to keep](docs/product/knowledge.md#choose-photos-for-a-gallery) or [combine scans into a PDF](docs/product/knowledge.md#combine-scans-into-a-pdf). Saved results have history and Undo. Temporary files stay outside Git. Cleanup requested by you or a workspace skill permanently removes processed inputs without Undo. Keep the originals elsewhere.

| Question | Guide |
| --- | --- |
| What can Codex read, change or open? | [Agent tools, window commands and safeguards](docs/architecture/tools.md) |
| How can I reuse my own workflow? | [Workspace instructions and skills](docs/product/skills.md#customize-a-workspace) |
| How do I connect my account? | [Codex setup, sign-in and isolation](docs/operations/README.md#codex-in-the-vm) |
| How can I add a project's history to a note? | [Read GitHub through Codex](docs/product/codex.md#research-a-github-project) · [Set up read-only access](docs/operations/README.md#github-through-codex) |

The [file guide](docs/product/workspace.md#create-or-replace-a-file) explains how editors, views and Codex work with ordinary files. Opening a view lets it read those files. Each write requires a user action or a specific Codex invocation.

## Run locally

Use Linux, Node.js 26.13.0 and Git 2.53.0. Try a disposable folder first.

```sh
npm ci
npm run build
notes=$(mktemp -d)
npm start -- "$notes"
```

Open [Space](http://127.0.0.1:4317) through a loopback port forward. Choose **New note**, enter a name and press Enter. Write a paragraph. Space [saves automatically](docs/product/notes.md#save-and-resolve-conflicts). Press `Ctrl+K` or `Cmd+K` and choose **Change history** to see the finished edit. During longer edits Space records a Git version every five minutes. It also records observed external changes. Press Ctrl+C to stop. Reuse the same folder on restart. Read [operations](docs/operations/README.md) before opening an existing folder.

## Checks

Install [agent-flow](https://github.com/MikD1/agent-flow) for `bk` and the [VM isolation dependencies](docs/operations/README.md#codex-in-the-vm). Run the checks from the repository root.

```sh
npx playwright install chromium
bk check && npm test && npm run build
```

The default suite uses disposable data and simulated model responses. Run `npm run test:release` for the packaged browser journeys. See [release checks](docs/operations/README.md#release-checks) for benchmarks, transfer and the separate opt-in live test.

## Docs

- [Product overview](docs/product/README.md) links to the guides for each workflow. The [interactive prototype](docs/product/mockup.html) uses simulated data.
- [Architecture](docs/architecture/README.md) explains the running system and links to the [technical design](docs/architecture/design.md).
- [View SDK](sdk/README.md) shows how to follow notes, tasks and CSV files, build a toolbar and [edit a record](sdk/README.md#csv-files).
- [Backlog](backlog/) holds open tasks and outcomes. Use `bk ls` for open work or `bk ls --all` for the full list.
