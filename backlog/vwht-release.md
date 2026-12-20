---
status: todo  # todo | done | dropped
priority: p1  # p1 (high) | p2 | p3 (low)
created: 2026-12-21
---
# Verify the complete first release and fix regressions

## Summary

Prove that a fresh installation can run the five agreed workflows on real files, recover from failures and move to another machine. Fix release defects, then leave a tested local build, repeatable checks and a short account of what was verified.

## Decisions

- Use disposable workspaces with realistic notes, conversations, attachments and Git history.
- Check both the user-visible result and the files that remain after restarting.
- Keep live account verification explicit. Deliver the local branch for review without publishing it.

## Outcome

Pending implementation.

---

# Agent notes

## Spec

**Prerequisites** — [tqap](tqap-codex.md) and all preceding [queue entries](../AGENTS.md#autonomous-v1-run) integrated. Review their Outcomes, known limitations and the [v1 scope](../docs/architecture/design.md#first-version-scope-and-constraints). Fix omissions and regressions within that scope here. Keep later ideas outside the release.

**Five required journeys**

Exercise the [design scenarios and recovery column](../docs/architecture/design.md#scenarios-that-drive-the-design) in a Linux VM through the forwarded port from a host browser. Use the actual packaged UI, service, worker, disk and Git. Automate the steps and inspect both UI and durable results.

| Journey | Required evidence |
|---|---|
| New knowledge base | Review examples, produce linked Markdown from notes and an export, interrupt, retry, then confirm removal of old notes. Preserve retained originals, new links and unrelated later content. |
| Reuse an original | Extract selected facts, reopen and consult the same PDF for an omitted detail. Show the citation, undo the note change and verify unchanged source bytes. |
| Organize Inbox | Answer a question, close the browser, reopen the original card, undo one change, undo the rest and redo only four after reload. Stop a partial run and inspect only completed effects. |
| Daily tasks | Reschedule from Today, inspect the source and duplicate occurrences, undo, navigate back to the same filters and scroll. Reopen a saved view against changed files offline. |
| Record decisions | Browse elsewhere while writing to the pinned note, follow an edit link, search and return from a cited message, undo without losing later writing, restart and continue. |

**Release checks**

- Automate all four [failure checks](../docs/architecture/design.md#checks-for-the-first-working-build). Lose a reschedule reply, crash a linked move at each specified point with and without outside edits, conflict a disconnected draft, and stop a browserless assignment with confirmation pending. Assert the exact Git index, changed paths, cards, drafts and rejection of late confirmations.
- Run the [copy and clone checks](../docs/architecture/design.md#portable-markdown-workspace) with fresh browser state and a changed absolute path. Verify tab restoration differences, saved settings and code, message search, citations, full file comparisons and selective undo before sign-in.
- Repeat the [search checks](../docs/architecture/design.md#checks-for-the-space-implementation), [custom view checks](../docs/architecture/design.md#saving-and-checking-a-view) and [action coverage check](../docs/architecture/design.md#space-api-and-visible-results). Record workload, VM resources, cold start, memory and query latency. Check partial indexing, fresh data after bulk changes, narrow layouts, keyboard use and the English UI with multilingual content.
- Exercise unavailable internet, CLI, isolation and expired login. Test isolation of workspaces, view instances and assignment attempts. Verify denied writes have no effects. Inspect diagnostics, committed records and browser responses for test credential leakage. Confirm that local features need no remote assets.
- Provide a repeatable default suite with a controlled model fixture and a separate, opt-in live smoke test for the [installed CLI](../docs/architecture/design.md#messages-and-tools). With permission and a signed-in disposable environment, verify real streaming, tool calls, interruption and reconnect. Record any unmet prerequisite and exact rerun command. Never count fixture results as live verification.
- Verify setup from a clean checkout and write the tested VM startup, configuration, troubleshooting, backup and recovery steps in [operations](../docs/operations/README.md). Update README and product docs, validate C4 and the data model against the delivered build and record decisions. Keep generated fixtures, personal files and credentials out of commits.

**Exit** — Fix in-scope failures and add regression coverage. Record the tested environment, commands, results per journey, review disposition and any unverified live checks in Outcome. Keep the task open for required checks that remain blocked. Distinguish locally passing automation from verified live readiness. Leave the integrated branch for review under the [run rules](../AGENTS.md#autonomous-v1-run).

## Plan

- [ ] Audit the five prior Outcomes against the release design and reproduce installation in a clean environment.
- [ ] Build reusable fixtures and automate all five user journeys through the production build.
- [ ] Run interruption, recovery, offline, portability, isolation and full action coverage checks.
- [ ] Measure representative workloads and check keyboard, layout and multilingual behavior.
- [ ] Run the separate live check when authorized and record its actual status and rerun instructions.
- [ ] Fix release defects, add regressions and repeat the complete suite against the final build.
- [ ] Verify the runbooks and architecture, complete independent review and record the release evidence.

## Log

The [future improvements](../docs/architecture/design.md#ideas-for-later-improvements) are outside acceptance. No public deployment, remote push or live data migration is part of this task.
