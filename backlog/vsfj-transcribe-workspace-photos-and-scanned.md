---
status: dropped  # todo | done | dropped
priority: p2  # p1 (high) | p2 | p3 (low)
created: 2026-12-23
---
# Transcribe workspace photos and scanned pages

## Summary

Let someone turn a whiteboard photograph into meeting decisions in a project note. Space displays images and reads PDF text, but a photo or an image-only PDF page still needs separate transcription.

## Decisions

- Use only the requested source so unrelated pictures stay private.
- Keep the original and cite the file or page so the user can check the transcription.
- Flag unreadable content and let the user review uncertain text before relying on it.

## Outcome

Dropped after Codex gained the ability to inspect selected images. Photo transcription quality remains unverified, and image-only PDF pages still need separate text recognition.

---

# Agent notes

<!-- Everything below is for agents. The developer doesn't need to read it. -->

## Spec

Check the [document tool](../docs/architecture/tools.md#working-through-a-folder) and [attachment workflow](../docs/product/notes.md#attachments-and-images). Choose how to extract text with the developer before adding dependencies or transmitting images. Preserve the existing text path. Use disposable fixtures for a whiteboard, mixed PDF, unreadable page and changed source. Verify the resulting note, reference, selective undo and byte-identical originals. Document supported inputs, data handling and setup in the notes, tools, skills and operations guides. A PDF viewer is independent.

## Plan

<!-- Checkboxes, ticked as work progresses. `bk` shows progress from this list. -->

## Log

<!-- Decisions made during the work: what — why — cost if wrong. -->
