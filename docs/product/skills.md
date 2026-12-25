# Personal workflows in Space

Start with an empty folder or your existing notes. You decide how to name files, structure notes and handle incoming documents. Setup is optional. Space never installs a default workflow.

## Set up with Codex

Choose **Set up with Codex** beside **New note** and **Open note** on the start page, or find it later in [Search Space](search.md). Both prepare a new Chat draft, “Help me set up this workspace.” You can leave it unsent and keep writing offline.

[Connect Codex](codex.md#connect-codex) if needed, edit the draft if you like and choose **Send**. Codex asks what you want to do first and how you work today. You can point to an existing note or say “I keep meeting notes beside each project. I want to end each one with decisions and open tasks.”

Codex proposes what that workflow needs. Accept all or part of the proposal, change it or stop there. Check the links to the agreed changes in Chat and [review or undo them](history.md#applying-and-undoing-edits).

## Customize a workspace

You can ask Codex to save a rule at any time or write it yourself. Choose **Show .space folder** in [Settings](workspace.md#settings) or **Search Space** to see your rules in **Files**.

| What you ask for | Where it applies |
| --- | --- |
| “Put today’s meeting notes in Travel just this once.” | This request only |
| “Always use YYYY-MM-DD in filenames.” | A workspace preference in `.space/instructions.md` |
| “Save this process for future meeting transcripts.” | A skill in `.space/skills/meeting-notes/SKILL.md` |

An explicit request to remember a rule is enough. Space asks Codex to check for existing rules, update them in place and link the changes. If Codex notices a pattern on its own, it should offer to save it and wait for your agreement. These are instructions to the model. You can edit or undo changes like other Markdown edits.

Write general preferences in `.space/instructions.md` (up to 64 KiB of UTF-8 text). A skill is a Markdown file describing one procedure. Create `SKILL.md` exactly one folder below `.space/skills/`. For example, save this in `.space/skills/meeting-notes/SKILL.md`.

```markdown
---
description: Turn meeting transcripts into project notes.
---

# Meeting notes

Save the note beside the project. Ask if the project is unclear.
End with decisions and open tasks. Link to the transcript.
```

Ask “From now on, include the owner of each task” to revise the skill. “Skip owners for this meeting” leaves it intact.

## What Codex receives

[Diagram of each request](../architecture/c4/README.md#what-codex-receives-on-each-attempt) · [Diagram of on-demand reads](../architecture/c4/README.md#what-codex-loads-on-demand)

Space sends its [core instructions](../../guidance/instructions.md), any workspace preferences and a skill catalog with each request and its [context](codex.md#context-at-send-time). The core stays in the installation. Your preferences supplement it. An empty or missing preferences file leaves the core in effect.

The catalog lists each skill’s folder name and path. Space checks the first 4 KiB for a summary of up to 240 characters. It uses the single-line `description:` field between the `---` lines above or falls back to a leading `# Title`. Both are optional. Keep secrets out of instructions and skills.

Codex uses `read` for the skills it needs and can request [tool details](../architecture/tools.md) by action name. For view development, it can read the [SDK guide](../../sdk/README.md) at `/sdk/README.md` and inspect example views.

**Retry** uses current guidance with the original request, completed changes and their undo states. Personal rules cannot grant tool permissions or bypass history. Only you can approve a deletion.
