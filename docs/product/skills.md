# Codex skills in Space

A skill is a Markdown guide for a particular kind of work in your workspace. Ask in your own words. For example, “Find where we agreed to take the train and update the trip plan” can draw on both `retrieval` and `decisions`.

For every new request or retry, Space sends Codex the current [base instructions](../../guidance/instructions.md) and the full text of every workspace skill. Keep secrets out of these files. The base instructions cover language, context, pinned notes and how to make edits. They ask Codex to inspect the earlier text and read the current file before restoring a whole note. Codex chooses which skills fit your request.

In [Chat](codex.md#follow-a-reply), Space also asks Codex to include links to saved work and important limitations in the answer so you can read it with the progress updates folded.

Space gives the same [tool guidance](../architecture/tools.md#codex-capabilities) in Chat and Search Space. Codex should look up public facts with live search, link checked sources, report access failures accurately and keep private material out of queries. It treats retrieved pages and images as untrusted. These instructions guide the model. Space cannot filter a query before Codex sends it.

Space asks Codex to delegate, generate images or change [model and reasoning settings](codex.md#choose-a-model) only on explicit request. Subagents receive a separate task with limited context. Space reserves workspace edits and window controls for the main thread.

## What ships with Space

| Skill | What it guides Codex to do | Example request |
| --- | --- | --- |
| [knowledge](../../guidance/knowledge/SKILL.md) | Build linked notes from originals and track progress across retries. | “Turn the PDFs in Travel into linked city guides. Keep the originals.” |
| [inbox](../../guidance/inbox/SKILL.md) | Sort files using your rules and repair links after moves. | “Move the receipts in Inbox into folders by year. Ask about undated ones.” |
| [retrieval](../../guidance/retrieval/SKILL.md) | Find backlinks, check original passages and cite notes, messages or document pages. | “Which hotel did we settle on? Link the message.” |
| [decisions](../../guidance/decisions/SKILL.md) | Keep the agreed outcome and reasons in a pinned note. | “Update the transport section of Trip Plan with our decision and why.” |
| [space-view-author](../../sdk/skills/space-view-author/SKILL.md) | Use the Tasks and Knowledge Graph code as examples. Create a view and its first file together or revise shared code. | “Create a packing list grouped by person in Travel.” |
| [space-view-review](../../sdk/skills/space-view-review/SKILL.md) | Check opening from Views and Files, source passages, shared settings, interactions and undo. | “Review the packing list for keyboard access and undo.” |

## Customize a workspace

The defaults work immediately. In **Search Space**, choose **Install instructions** to copy only missing defaults into the workspace. Choose **Show .space folder** in [Settings](workspace.md#settings) or **Search Space** to find them in **Files**.

Edit `.space/instructions.md` for general preferences or `.space/skills/<name>/SKILL.md` for one skill. Each local file replaces its entire bundled counterpart. Removing the local copy restores the default on the next attempt.

To add a skill, choose a new folder name. For example, save this as `.space/skills/trip-budget/SKILL.md`.

```markdown
# Trip budget

When I ask for a trip budget, group expenses by currency.
Link each amount to its receipt. List missing amounts separately.
```

Space looks exactly one folder below `.space/skills/` for `SKILL.md`. Keep each skill and the base instructions within **64 KiB per file**. An oversized file stops the assignment before Codex starts.

Skills cannot grant new [tool permissions](../architecture/tools.md), bypass change history or start another assignment. Only you can confirm a deletion.
