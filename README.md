# Space

Space is a personal Markdown workspace for writing notes, finding past decisions and managing daily tasks. Your files stay in a folder you own. You can ask Codex to organize material, create linked notes or build a view over the same files.

## Run locally

Use Linux, Node.js 26.13.0 and Git 2.53.0. Install dependencies once and start the bundled app in a disposable workspace.

```sh
npm ci
npm run build
notes=$(mktemp -d)
npm start -- "$notes"
```

Open [Space](http://127.0.0.1:4317) through a loopback port forward. Choose **New note**, enter a name, write and save. Inspect the result in **Change history**. Press Ctrl+C to stop. Reuse the same folder on restart. Space creates Git commits in this directory, including observed external edits. See [operations](docs/operations/README.md) before opening an existing folder.

To use Chat, follow [Codex setup](docs/operations/README.md#codex-in-the-vm) in the VM. Local notes, views, search and history work before sign-in. Use **Search Space** for **Open tasks**, **Bookshelf** or a one-time request.

For tests install [agent-flow](https://github.com/MikD1/agent-flow) for `bk` and run the following from the repository root. The offline suite uses disposable files, local Chromium and a controlled App Server fixture. Install the [VM isolation dependencies](docs/operations/README.md#codex-in-the-vm) for the fixture. With the native CLI installed, two signed-out checks exercise direct calls and a simulated model turn.

```sh
npx playwright install chromium
bk check && npm test && npm run build
```

Run `npm run test:release` for the packaged browser journeys alone. See [release checks](docs/operations/README.md#release-checks) for the host browser, fresh VM, benchmark and optional authenticated check. The [release report](backlog/vwht-release.md#outcome) covers the single-VM build and signed-in Codex check.

The [interactive prototype](docs/product/mockup.html) is an offline reference with simulated data. The [technical design](docs/architecture/design.md) defines the release scope.

## Develop the first release

With [agent-flow](https://github.com/MikD1/agent-flow) installed and this setup on local `main`, send the following request to the coding agent in this checkout. Send it again to resume.

```text
$agent-flow:af-work Run or resume the full Space v1 queue in AGENTS.md. Integrate each reviewed, passing task into local v1 and continue through release verification. Leave main unchanged.
```

The agent works through six tasks in order, recording progress in each file. The [run rules](AGENTS.md#autonomous-v1-run) let it integrate a task locally once tests and review pass. The run ends with a local branch for review. A live Codex test needs a signed-in VM and permission to send a request. The default tests use disposable workspaces and a controlled substitute for the model.

Use `bk ls` in the active checkout for progress, `bk show 3vgy --full` for the first task and `bk check` to validate task files. Each task includes its prerequisites, acceptance checks and remaining steps.

## Docs

- [Product](docs/product/README.md) covers the user workflows, release boundaries and interface.
- [Architecture](docs/architecture/README.md) explains the running components and data model.
- [Operations](docs/operations/README.md) covers the local environment, data, credentials and recovery.
- [View SDK](sdk/README.md) documents the offline runtime and examples available through Search Space.
- [Backlog](backlog/) contains the implementation tasks.
