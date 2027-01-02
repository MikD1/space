---
status: todo
priority: p2
created: 2027-01-02
---
# Protect unsaved custom view forms during shared code updates

## Summary

An update to shared code can reload a custom view while someone is typing. Protect unsaved input across variants and windows so a code change cannot silently discard it.

---

# Agent notes

## Spec

Use the expense editor in a disposable workspace. Try a shared source edit and undo with an unsaved form in another tab or window. Check that the user can recover their text without exposing draft values to the agent.

## Log

- Review of [3z3m](3z3m-provide-an-on-demand-space-workspace.md) found that [CustomPane](../client/custom.tsx) keys the instance by code revision and preserves an editing instance for source moves. The [window state](../client/window.ts) sent to agents lists file drafts and omits form drafts.
- Reproduced in Chromium with the [expense editor](../sdk/recipes/expenses/view.js) and a disposable CSV. While a changed description had Save enabled, `inspect` showed the open implementation and an empty `unsaved` list. A shared HTML change via `updateSource` closed the form. The CSV retained its original contents.
