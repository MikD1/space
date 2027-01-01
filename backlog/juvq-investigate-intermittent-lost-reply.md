---
status: todo
priority: p3
created: 2027-01-02
---
# Investigate intermittent lost reply check in daily tasks

## Summary

The daily tasks test saw one task request when it expected two after a simulated lost reply. Find out whether the client skips the retry or the check runs before it arrives. Preserve the guarantee of one applied edit with the same operation ID on retry.

---

# Agent notes

## Spec

Reproduce the sequence in [release-daily.test.ts](../test/release-daily.test.ts#L38) under load. Compare the time of the aborted response, the retry, the workspace notification and the appearance of Undo.

## Log

- During fw88, the full suite failed once at line 52 with one recorded request. The unchanged isolated test passed.
