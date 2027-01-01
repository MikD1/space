---
status: todo  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2027-01-01
---
# Permanently clear processed files from Incoming

## Summary

Let Codex permanently remove processed temporary copies when the request or an applicable workspace skill calls for cleanup. The user keeps originals separately. A finished gallery can free the space taken by the full shoot without committing the rejected photos.

## Decisions

- Only files inside the root Incoming folder qualify for permanent cleanup. There is no trash, Git copy or Undo for this action.
- Run cleanup without a second prompt when requested or specified by the skill. Reading and copying alone leave all inputs in place.
- Verify a shared result before clearing any inputs it depends on. For independent work, clear only successful items.
- Preserve failed, unreadable, changed and newly arrived files. Report what was kept, removed and skipped.
- Keep ordinary files, including the saved selections, under the usual recovery rules.

## Outcome

<!-- When finished: what changed, decisions the agent made on its own, follow-up tasks. -->

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Depends on [wz84](wz84-keep-incoming-files-outside-git.md), [euaq](euaq-let-codex-process-large-inputs-and.md) and [caas](caas-copy-selected-incoming-files-into.md). Implement [permanent cleanup](wz84-keep-incoming-files-outside-git/product.md#permanent-cleanup) and verify the combined workflow.

- Give the main agent a clearly described, non-undoable cleanup action limited to verified processed entries of the current assignment in Incoming. Explain in guidance when to call it and how to verify results. Use the existing request or skill as the instruction. No time-based purge, blanket folder removal or per-file confirmation. Keep scripts read-only and restrict the exception to this action. Preserve ordinary deletion checks everywhere else, including other Git exclusions.
- Verify the result and all selected copies for a gallery before removing any inputs. Retain the set if publication or verification fails. Once verified, both saved and deliberately rejected inputs qualify. Independent work may clear successful items separately. Do not equate enumeration or a failed read with completed processing.
- Recheck active attempt, containment and observed file identity for each deletion. Protect against links, concurrent replacements and reused paths, including replacements with identical bytes. Keep enough local state to reconcile lost replies, stop, crashes and retries. Never reapply a deletion to a new file. Surface partial results without a misleading Undo control. Persist no temporary file contents, inventories or deletion manifests in Git.
- Exercise the [300 to 30 scenario](wz84-keep-incoming-files-outside-git/product.md#event-gallery) in disposable workspaces with a simulated agent. Verify all 300 temporary copies disappear only when requested, the 30 saved copies and gallery work offline after restart and cloning, and undoing results cannot restore inputs. Cover a skill instruction alone, no cleanup instruction, a failed gallery save, an unreadable input, an interrupted cleanup and a file replaced during retry. Confirm ordinary Git history and Undo remain intact.
- Document the narrow exception to [the history invariant](../docs/architecture/design.md#invariants-for-changes) in the design, decisions and data model. Align workspace warnings, history, Codex, knowledge, agent tools and skills, guidance, backups and recovery docs. Regenerate affected diagrams with af-architecture. No compatibility path, migration or history rewrite.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
