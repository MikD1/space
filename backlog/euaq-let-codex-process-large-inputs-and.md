---
status: done  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2027-01-01
---
# Let Codex process large inputs and inspect script output

## Summary

Let Codex work through large collections and read files of any size or type. A workspace skill can decide when to inspect an original, run a script or show the model a preview from that script. Intermediate output stays outside Git.

## Decisions

- Remove fixed Space limits on input size, collection size, total bytes per attempt and file formats for agent reads.
- Read incrementally so a large file can be processed on a machine with less memory than the file size.
- Leave selection, conversion and preview generation to the request, skill or script. Space provides access to the results.
- Explain when a model or installed tool cannot interpret a file. Keep skipped files available.

## Outcome

[Agent reads](../docs/architecture/tools.md#working-through-a-folder) can page through collections, stream arbitrary files through offline scripts or continue at a byte offset. Codex can inspect a selected original or the output of its own script. The installation imposes no image format list or per-attempt input budget. Preview generation and selection stay with the agent.

Offline tests covered 406 entries, three distinct 22 MiB PNGs, a 6 GiB sparse input, script reads beyond 256 MiB and a simulated provider receiving a selected preview. Live model acceptance, selection quality, latency and account consumption remain unverified. No follow-up task was created.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Depends on [wz84](wz84-keep-incoming-files-outside-git.md). Implement [agent access and processing](wz84-keep-incoming-files-outside-git/product.md#process-and-keep-the-results). See [offline observations](wz84-keep-incoming-files-outside-git/product.md#evidence-before-implementation).

- Support incremental access to authorized ordinary files, including Incoming, independent of extension and browser preview support. Keep the offline script mount read-only and protect Git and service files. Provide range or streaming access and continuation across bounded calls. Neither a page size, command timeout, output bound nor a whole-file buffer may set a total input limit. Preserve isolation, cancellation and clear resource errors.
- Replace the [agent image preparation](../server/agent-images.ts) path that reads a whole Base64 resource, filters four formats and enforces 20 MiB per file and 64 MiB per attempt. Let Codex inspect supported originals or an explicitly selected script result in the current attempt's private scratch directory. Hand off only the checked file to the CLI. Keep scratch private, reject path escapes, links, stale or cross-attempt requests, and clean up on stop and completion.
- Preserve access to raw bytes even if a decoder or the selected model rejects direct viewing. Report the reason and allow a script to supply a compatible output. Distinguish model, disk and runtime limits from Space input policy. Keep ordinary browser preview limits and unrelated image generation rules separate. No built-in contact sheets, gallery algorithm or mandatory conversion. Replace affected contracts and callers together.
- Test multiple inventory pages, more than 64 MiB of distinct valid images, a single valid image over 20 MiB, an unfamiliar binary format, incremental reads beyond 256 MiB and a multi-GiB sparse file. Use deterministic tools to exercise direct viewing, script output, an unsupported input, stale files, stop, retry and isolation. Prove a simulated provider receives the selected preview without any Git publication. Report live model limits and quality as unverified unless separately authorized.
- Align tool schemas, agent guidance, tools and skills guides, Codex product guide, runtime design and operations limits. Update affected isolation diagrams through af-architecture. Copy and cleanup are separate tasks.

## Plan

- [x] Add bounded, resumable raw reads with no aggregate input limit.
- [x] Prepare originals and scratch images privately without the old format and size filters.
- [x] Exercise large inputs, isolation and cancellation with simulated responses.
- [x] Align agent instructions and runtime docs, run checks and get independent review.

## Log

- Keep each raw tool reply small with 4 KiB byte ranges. Scripts avoid many round trips. Inline reads and document extraction above 32 MiB point to these alternatives, so callers may have to switch tools.
- Stream to a private file and expose the checked copy to the CLI. This keeps incomplete copies and the scratch mount private. Preparing large images uses temporary disk space.
- Review identified an unreadable directory that could block a whole attempt. Mask inaccessible temporary subtrees in the command sandbox and report unreadable inventory entries so a partial review is visible.
