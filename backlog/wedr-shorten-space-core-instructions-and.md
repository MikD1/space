---
status: done
priority: p2
created: 2026-12-25
---
# Shorten Space core instructions and verify live Codex workflows

## Summary

Keep common behavior in a shorter Space core and let private tools explain their own arguments. Exercise the result with authenticated Codex in a fresh test workspace. Check the actual notes, views, links and browser state and leave the sample data available on the local stand.

## Decisions

- Compare progressively smaller instructions on the same strong model, including an empty control. Reset the sample for each variant and hold the tool catalog constant.
- Keep user choices and cross-tool safeguards separate from argument descriptions. A successful edit alone cannot establish that the agent respects standing preferences or preserves user control.
- Use only synthetic studio data. Keep transcripts and raw diagnostics out of the repository.

## Outcome

The [core](../guidance/instructions.md) is 223 words, down from 687. The [live trials](wedr-shorten-space-core-instructions-and/verification.md) identified missing completion markers and misplaced personal guidance in the shorter controls. The stand retains the studio example, saved rules and working custom view.

The [tools guide](../docs/architecture/tools.md#request-context) explains where behavior, request context and tool schemas enter the session. The [skills guide](../docs/product/skills.md#what-codex-receives) covers the owner's files. Follow [nezb](nezb-keep-search-space-progress-separate.md) for a one-off search formatting issue.

---

# Agent notes

## Spec

Reduce the installed core based on observed behavior. Keep the existing transport, access rules, retry semantics, skill selection and consent boundaries. Verify the private tool descriptions offline. Check signed-in runs separately on the local stand with real browsers, source files and history. Compare note operations and user configuration across variants. Exercise saved and custom views, commands and a new conversation on the chosen version. Document the results and remaining uncertainty.

## Plan

- [x] Add an empty-folder sample and check the tool catalog and schemas.
- [x] Compare the baseline, shorter versions and empty control.
- [x] Select the smallest defensible core and verify personal guidance, views, search and window behavior.
- [x] Update documentation and run the repository checks.
- [x] Review independently, resolve findings and leave the stand running.

## Log

- The developer authorized authenticated tests and replacement of the local test data. Save the original folder beside the stand for recovery.
- Use the model picker to set GPT-6.3-Astra High for both modes. Keep both windows open to catch routing errors.
- Both the empty and 79-word variants lost all completion markers on a folder pass. Both also needed multiple saved revisions to repair links. Keep explicit folder and link guidance. The empty core misplaced personal preferences, so retain the two canonical paths.
- Keep consent, source trust, retry, privacy and capability limits independent of sample success. The examples cannot establish safety across all possible inputs.
- Independent review found two missing details. The shared cursor schema now describes pagination and index coverage. The view invocation action warns that opening or refreshing a view cannot authorize writes. Keep these details with the tools and test their discovery.
- The known [Files focus failure](diar-keep-keyboard-focus-on-the-intended.md) recurred once in a full run. Its targeted rerun passed unchanged. The final `bk check && npm test && npm run build` passed with 292 tests and no skips. The reviewer confirmed both fixes.
