<!-- agent-flow:start -->
## Project docs and workflow (agent-flow)

The developer steers this project through short docs, not by reading code. Keep the docs true.

- `README.md`: what the product is, how to run it, links.
- `docs/product/`: detailed product behaviour and business rules (if present).
- `docs/architecture/`: overview, C4 model (`c4/`, LikeC4), data model, decisions.
- `docs/operations/`: environments, deploy, configuration and secrets, backups, monitoring.
- `backlog/`: tasks, one Markdown file each (af-backlog skill and its `bk` tool).

Rules:

- When a change affects product behaviour, architecture, the data model or operations, update the matching doc in the same branch.
- Docs describe the current state. Rewrite and shorten them instead of appending history.
- Diagrams come from the LikeC4 model. Regenerate them with af-architecture; never edit `docs/architecture/c4/README.md` by hand.
- Record decisions that are costly to reverse in `docs/architecture/decisions.md`.
- Work outside the current task goes to the backlog as a new task.
- Language: write every artifact (code, comments, docs, backlog tasks, commit messages, PR descriptions) in the artifacts language below. Talk to the developer in the language of their request, unless they ask otherwise.
- Choose the skill that fits the request.
  - `af-brainstorm` develops a product description (`product.md`), resumes after mockups for technical design (`design.md`) and can turn the agreed design into tasks.
  - `af-mockups` turns a brief into a clickable prototype.
  - `af-work` takes a task through implementation and review.
  - `af-backlog`, `af-architecture` and `af-setup` handle the backlog, architecture and project setup.

### Project settings

- Artifacts language: English
- Main branch: main
- Test command: `bk check` for the current documentation-only repository. Starting with `3vgy`, run `bk check && npm test && npm run build` from the repository root. Update this setting and the README when the scripts land.
- The [product brief](docs/product/README.md) and [technical design](docs/architecture/design.md) define v1. Keep their agreed requirements intact. The [scope](docs/architecture/design.md#first-version-scope-and-constraints) takes precedence over exploratory prototype behavior. Keep the prototype as a reference. Use the actual paths here in place of the generic skill filenames above.
- For a single task, use normal `af-work` merge approval. The following override applies only when the developer requests the full v1 run.

### Autonomous v1 run

Use `af-work` for each task in this order. The first unfinished task on local `v1` is next. A task is integrated only when its file is `done` on that branch. The task files hold the plans and logs.

1. [3vgy](backlog/3vgy-workspace.md) serves one workspace and records recoverable writes.
2. [9u5f](backlog/9u5f-notes.md) delivers the note editor, navigation, files and history.
3. [asds](backlog/asds-search-tasks.md) adds local search, commands, tasks and saved filters.
4. [j6si](backlog/j6si-views.md) runs custom views and ships the SDK.
5. [tqap](backlog/tqap-codex.md) connects Codex and delivers conversations and background work.
6. [vwht](backlog/vwht-release.md) verifies the integrated service and fixes release defects.

**Start or resume.** Inspect the current branch, working tree and local task branches first. On the first run, verify that local `main` contains this setup and create `v1` from it. On later runs, reuse `v1`. Treat `v1` as the base and integration target for these six tasks. Keep the same checkout. Inspect task status on `v1` with `git show v1:backlog/<filename>` even when a task branch is checked out. Preserve work in progress and unrelated changes.

**Work.** Resume the existing `t/<id>` or `t/<id>-<slug>` branch for the next task from its Plan and Log, including any uncommitted progress belonging to it. Otherwise create `t/<task filename without .md>` from `v1`. Record decisions and checkpoint meaningful progress in commits with the task ID. A task marked `done` only on its own branch still needs integration. Resolve in-scope defects before advancing. Record unrelated ideas separately in the backlog without extending this run.

**Verify and integrate.** Run the project checks, exercise the task's acceptance cases, update the affected docs and obtain the independent review required by `af-work`. Fix confirmed issues and rerun affected checks. Record results, limitations and decisions in the task. Mark it `done` with its Outcome and commit. Switch to `v1`, fast-forward it to the checked branch with `git merge --ff-only <task-branch>`, then remove the merged task branch with `git branch -d <task-branch>`. Continue automatically. On resume, clean up a leftover completed task branch only after verifying it is already merged. Never reset a divergent branch to force progress.

**Boundaries.** Make routine engineering decisions locally. Use disposable workspaces and deterministic test doubles for external services. An authenticated model call requires permission. Keep live checks separate and identify unverified results explicitly. Follow the remaining `af-work` approval rules for sensitive or irreversible operations and external effects. If blocked, finish independent checks, record the exact blocker and next step, and keep unfinished work resumable. Do not mark missing evidence as a pass.

**Finish.** Report the six outcomes, test and review evidence, any pending live checks and the diff against `main`. Leave `v1` ready for the developer's decision. Do not merge into `main`, push or deploy as part of this run.
<!-- agent-flow:end -->
