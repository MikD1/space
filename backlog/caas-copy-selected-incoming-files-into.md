---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2027-01-01
---
# Copy selected Incoming files into workspace history

## Summary

Let Codex keep selected files from Incoming in an ordinary workspace folder. For example, copy 30 chosen photographs into an event folder and create a gallery that still works after the temporary collection is gone.

## Decisions

- Preserve the original bytes and leave the temporary copy in place until cleanup.
- Save only the choices. Each saved file gets normal history and Undo.
- Keep existing destinations intact and report conflicts. Retrying interrupted work must not create duplicates.
- Build the gallery with ordinary workspace files and links. Keep the choice of presentation with the agent.

## Outcome

The main agent can [copy a selection](../docs/architecture/tools.md#temporary-copies) into an unused ordinary path. The destination gets full history, a change card and individual or grouped Undo and Redo. The service copies the bytes directly without routing them through the model. Git records the selected bytes at their destination.

The gallery check compared 30 saved PNGs with their inputs, verified all links in a clone and checked that none of the other 270 file objects appeared in reachable commits. A 256 MiB plus one byte copy survived grouped Undo, restart and Redo without its source. General large-file history remains with [s38c](s38c-handle-undo-limits-for-large-files-and.md).

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Depends on [wz84](wz84-keep-incoming-files-outside-git.md). Can proceed alongside [euaq](euaq-let-codex-process-large-inputs-and.md) using predetermined selections. Implement the copy step of the [event gallery](wz84-keep-incoming-files-outside-git/product.md#event-gallery).

- Add a discoverable service action for the main agent that copies a specified Incoming file at its observed identity and revision to a new ordinary workspace path. Validate the attempt, source, destination and operation ID. Reject collisions, ignored destinations, unsafe aliases, protected paths and stale inputs. Preserve the observed bytes regardless of format. Use a server-side data path so file contents never need to pass through the model for copying.
- Integrate with Git publication, recovery, change cards, individual and grouped Undo and Redo. Bound memory when copying and restoring large files. Handle the existing 256 MiB Git output boundary for these copies, including Redo after the source has gone. Coordinate with [s38c](s38c-handle-undo-limits-for-large-files-and.md) on shared recovery code. Leave general historical recovery to that task.
- Ensure publication can be verified before cleanup. Return the actual saved path and revision. Retry must respect completed or undone changes. Reject or recover interrupted writes without publishing partial files. Keep per-input source metadata local. Explain partial outcomes and let Codex link only to saved copies.
- In disposable workspaces use deterministic selections from 300 distinct files, including namesakes in different folders. Verify 30 byte-identical copies, working relative gallery links after removing the temporary directory, ordinary history, a fresh clone and zero rejected images across all commits. Exercise source changes, conflicts, failed writes, retry, stop, restart and large-file Undo and Redo. Use simulated model responses.
- Update the workspace, knowledge and history guides, agent tools and skills, guidance, technical design, data model and relevant recovery instructions. No automatic cleanup, new gallery UI or photo ranking.

## Plan

- [x] Copy a verified selection through a service action and record only the saved path.
- [x] Support recovery and streamed Undo and Redo for large copies.
- [x] Test selection, collisions, retry and recovery in disposable workspaces.
- [x] Update documentation, run project checks and independent review.

## Log

- Stream through Git with filters disabled and record the saved content revision. Large copies incur extra disk reads to validate both the source and Git blob. Change details show the size above 16 MiB.
- Keep destinations outside service paths and active view definitions to avoid installing temporary files as workspace configuration. The agent must choose an ordinary name.
- Review exposed rollback based solely on identical bytes. Record the identity of installed entries in the local journal and preserve an uncertain external creation. An interrupted install can require manual recovery.
