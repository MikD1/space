---
status: done  # todo | done | dropped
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
- At the developer's request, use only the current VM for this run. The developer will test a fresh VM separately. Keep the cross-machine procedures available.

## Outcome

All five packaged journeys passed on one Ubuntu 26.04 arm64 VM with Node 26.13.0 and Git 2.53.0. A controlled driver or isolated App Server fixture supplied the model side for these journeys. Fixed folder undo, keyboard focus during live view updates and private tool execution through the native CLI.

| Journey | Local evidence |
|---|---|
| New knowledge base | Reviewed notes, JSON and a PDF, stopped, retried once and checked the two linked notes. Deletion required review. Undo kept a new booking file and its folder. |
| Reuse an original | Reopened the PDF after restart, cited the second page and undid extraction. Source bytes matched in Git and on disk. |
| Organize Inbox | Answered the question, closed the browser, reopened the card and restored four of five changes. Stop rejected a delayed approval after two moves. |
| Daily tasks | Dropped the reply after commit. One operation moved one due date. Both custom rows and the source reflected it. Undo, Back, filters, scroll and offline reopening passed. |
| Record decisions | Wrote to the pinned note while browsing, returned from a cited search result, undid selectively and continued after restarting. |

**Checks and review.** `bk check && npm test && npm run build` passed in the checkout and in a clean local archive of 4ad21eb after `npm ci --offline`. Both runs passed 148 tests with no skips. All 18 release checks also passed with a separate loopback-only browser connection inside this VM. Two launches verified a save across restart. LikeC4 validated four source files. Independent review identified a folder identity defect and gaps in the Git pull and bookshelf checks. The fixes and the later CLI and keyboard changes passed independent re-review. No release blockers remain within the agreed VM scope.

**Signed-in Codex.** With explicit permission, `SPACE_LIVE_CODEX=1 npm run test:live` passed using ChatGPT and native CLI 0.177.1. The model read a disposable note through the private tool and streamed its random marker. The CLI acknowledged interruption and a fresh connection preserved the stopped assignment. The note was unchanged and history was empty. Script execution and mutations were tested offline.

**Coverage boundary.** The service, forwarded browser traffic, clean checkout, relocated copy and full clone ran inside this VM. The [separate host browser](../docs/operations/README.md#host-browser) and [fresh VM transfer](../docs/operations/README.md#fresh-vm-transfer) remain unverified. The developer will handle the fresh VM check.

---

# Agent notes

## Spec

**Prerequisites** — [tqap](tqap-codex.md) and all preceding [queue entries](../AGENTS.md#autonomous-v1-run) integrated. Review their Outcomes, known limitations and the [v1 scope](../docs/architecture/design.md#first-version-scope-and-constraints). Fix omissions and regressions within that scope here. Keep later ideas outside the release.

**Five required journeys**

Exercise the [design scenarios and recovery column](../docs/architecture/design.md#scenarios-that-drive-the-design) through a forwarded port with the service and browser on the current Linux VM for this run. Use the actual packaged UI, service, worker, disk and Git. Automate the steps and inspect both UI and durable results.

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

- [x] Audit the five prior Outcomes against the release design and reproduce installation in a clean environment.
- [x] Build reusable fixtures and automate all five user journeys through the production build.
- [x] Run interruption, recovery, offline, same-VM portability, isolation and full action coverage checks.
- [x] Repeat the journeys with a forwarded browser connection and import the generated fixture at a new path within this VM.
- [x] Measure representative workloads and check keyboard, layout and multilingual behavior.
- [x] Run the separate authorized live check and record its actual status and rerun instructions.
- [x] Fix release defects, add regressions and repeat the complete suite against the final build.
- [x] Verify the runbooks and architecture, complete independent review and record the release evidence.

## Log

- Audited the five integrated Outcomes against the release design. The isolated native CLI was previously checked without a turn. Require separate proof of real streaming and interruption. Never infer model behavior from a controlled response.
- Use Chromium over a local TCP relay for routine runs and a fixed loopback port with an optional CDP tunnel for a dedicated host browser. The relay verifies HTTP and WebSocket traffic. It cannot establish host forwarding or a different VM installation.
- Kill a disposable service with SIGKILL after the first replacement and immediately after advancing the ref. All four combinations with and without intervening edits preserved separate index and working versions, repaired or retained links and restored the correct receipt count. Conflicts preserve the journal and warn. The disconnected draft blocked close and showed both versions.
- A release case exposed a folder undo defect. A separately created folder with a later child prompted for an empty deletion and failed on confirmation. Check actual children while planning reversals and again before publication. Keep the folder when children remain. The user must remove that folder manually if it becomes empty later.
- Ubuntu 26.04 LTS arm64, 8 vCPUs, 7.7 GiB RAM, Node 26.13.0, Git 2.53.0, bubblewrap 0.11.1, native Codex 0.177.1. `node test/bench.ts` measured 3,000 notes, 2,000 transcripts, 12,000 messages, 18,000 tasks and 7,139,680 bytes. Listen 454 ms, full index 2,404 ms, peak process RSS 327 MiB. HTTP p95 10.2 ms during startup (67 queries), 8.7 ms idle (30), 16.7 ms during 1,000 replacements (19). The last numbered replacement became searchable in 735 ms. A separate paginated count found all 1,000 replacements. Chromium verified KY and fauc against the prototype. Reviewed Tasks at 390 px.
- Keep the live check opt-in because it uses the signed-in account. Require the exact random note marker from real delta events, an accepted interrupt or interrupted completion, and a fresh account connection. The test can fail if the model finishes before interruption.
- Clean `git archive` of 74230ea with `npm ci --offline`, `bk check`, 145 tests and `npm run build` passed. Two `PORT=0 npm start` launches on the same disposable folder verified a browser save, unchanged Git tip, tab restoration and history after SIGINT. This used cached packages and Chromium.
- Independent review reproduced two ways for an implicit parent to be replaced, after moving the original folder or after undo and redo with a new parent. The failing preview named a different folder. Restrict cleanup to parents created by the current application, untouched by later folder operations and containing a removal. The confirmation tests now preserve both replacements after restart.
- Review also prompted a separate local `git pull --ff-only` with a changed task and link. The worker picked up the new text and date and the service rejected a stale checkbox at the same offset. Revised the benchmark wording to distinguish timing one query from checking all results. Chat chose three unread titles from the active shelf including the selected book. Both variants gained independent author sorting and one undo restored title order. A plain JavaScript redraw retained the same actions, blocked passive writes and made one requested edit through the original conversation. The reviewer rechecked both folder cases and the shelf after the fixes.
- A full run inside an extra bubblewrap namespace denied nested user namespaces. Six CLI fixture journeys could not connect there. Use the VM directly for the service and keep script isolation enabled. With only loopback in that namespace, all 37 local editor, search, task, view, isolation and recovery tests passed. A separate export passed, followed by all four import checks against the read-only fixture in the isolated filesystem. The same VM kernel served both runs.
- The slower CDP tunnel exposed an unhandled cancellation when a plain custom button opened a source in the same tab. The fixture now handles frame closure and propagates other failures. Documented cancellation in the SDK.
- LikeC4 validated four source files. A clean export matched the checked-in README byte for byte, including its generated final blank line. Reviewed stored records, assignment receipts and the data model. Build warnings concern the 1.06 MB uncompressed app chunk and client-only directives in Lucide.
- `bk check && npm test && npm run build` passed on 948ad6a with 145 tests and no skips. Catalog checks covered each shared operation and browser command. Tests rejected cross-workspace, expired attempt and passive view writes. Simulated account details were absent from diagnostics, API replies, the transcript and Git history. The installed 0.177.1 CLI used an empty offline home. The live runner rejected a missing opt-in.
- `SPACE_HOST_CDP=http://127.0.0.1:19222 npm run test:release` passed all 18 checks with Chrome 160 in a separate loopback-only network namespace. A pair of local forwards carried application and CDP traffic, with the service running directly in the Linux VM. This validates the harness and offline assets. Both endpoints still ran within the VM.
- The developer limited the run to this VM and authorized the signed-in check. Early live turns streamed text without returning the private note marker. A signed-out, local model fixture reproduced the reason. CLI 0.177.1 denied model-initiated MCP calls under its noninteractive policy even though direct calls succeeded.
- Advertise and authorize only `space` and `run_script` in the private App Server process. Keep the thread read-only, deny CLI approval prompts and require user confirmation in Space for deletions. The CLI version now matters for tool policy as well as transport. The offline regression runs a full turn with the real CLI and no login. Dropping either tool's approval made its assertion fail.
- After the fix, the separate live check passed the private read, streamed marker, interruption and reconnect. It used a temporary workspace with one generated note. Only the authenticated read was exercised live. See [release checks](../docs/operations/README.md#release-checks) for opt-in requirements.
- A full run exposed a race in the browser test for unreadable files. Automatic reindexing removed Retry between the simulated repair and the click. Repair the fixture as the browser sends the retry request, verify its HTTP response and check that the missing result appears and the warning clears. Five consecutive focused runs passed.
- Independent review of the CLI fix and Retry test found no blocking issues. The reviewer ran 19 targeted offline tests. A clean archive of 3edd73d passed all 146 tests, build and a save across two service launches.
- The working checkout exposed a keyboard failure after a task list reload. Changing an unrelated file also reproduced it in both examples. A redraw discarded the focused control. Keep the existing task rows and their publications until the page inputs or a revision change. Restore book focus by path, revision, checkbox and action while the view has focus. A changed source can intentionally lose focus to avoid targeting another item. Both regression tests failed on the old examples. Both and the original reload test passed five consecutive runs after the fix.
- Independent review of the two views passed five focused tests. The reviewer also verified preservation of the open date dialog, keyboard focus on a book action and loss of focus for a replacement at the same offset.
- Final checks on 4ad21eb passed in both directories. Chromium saved a note in the clean installation. After SIGINT and a second `PORT=0 npm start`, its bytes, Git tip, tab and history were intact. No live calls were used in either suite.
- Repeated the full 18-check CDP run on 4ad21eb with Chrome 160 inside a loopback-only network namespace on this VM. Both ends of the tunnel were local. No separate machine or host browser was used.
