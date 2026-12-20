# Space

Space is a personal Markdown workspace for writing notes, finding past decisions and managing daily tasks. Your files stay in a folder you own. You can ask Codex to organize material, create linked notes or build a view over the same files.

## Run locally

The [interactive prototype](docs/product/mockup.html) is the runnable artifact today. Open the file directly in a browser. It works offline and simulates the filesystem and Codex. Reloading resets the demo.

Try postponing “Choose a faucet” in `Tasks`, then open “Apartment” and undo the change. The [prototype guide](docs/product/README.md#interactive-prototype) also walks through organizing an inbox and recording decisions in Chat.

The service is specified in the [technical design](docs/architecture/design.md). The first task adds the Linux VM build, start and test commands.

## Develop the first release

With [agent-flow](https://github.com/MikD1/agent-flow) installed and this setup on local `main`, send the following request to the coding agent in this checkout. Send it again to resume.

```text
$agent-flow:af-work Run or resume the full Space v1 queue in AGENTS.md. Integrate each reviewed, passing task into local v1 and continue through release verification. Leave main unchanged.
```

The agent works through six tasks in order, recording progress in each file. The [run rules](AGENTS.md#autonomous-v1-run) let it integrate a task locally once tests and review pass. The run ends with a local branch for review. A live Codex test needs a signed-in VM and permission to send a request. The default tests use disposable workspaces and a controlled substitute for the model.

Use `bk ls` in the active checkout for progress, `bk show 3vgy --full` for the first task and `bk check` to validate task files. Each task includes its prerequisites, acceptance checks and remaining steps.

## Docs

- [Product](docs/product/README.md) covers the user workflows, release boundaries and interface.
- [Architecture](docs/architecture/README.md) distinguishes the prototype from the agreed design.
- [Operations](docs/operations/README.md) covers the local environment, data, credentials and recovery.
- [Backlog](backlog/) contains the implementation tasks.
