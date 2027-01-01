# Personal workflows in Space

Start with an empty folder or your existing notes. You decide how to name files, structure notes and handle incoming documents. Space never installs a default workflow.

## Plan a workflow in Chat

Open **Chat**, [connect Codex](codex.md#connect-codex) if needed and describe what you want to do in your own words. For example, “Help me organize my meeting notes.”

Codex asks how you work today. You can point to an existing note or explain, “I keep notes beside each project. I want to end each meeting note with decisions and open tasks.”

Codex proposes what that workflow needs. Accept all or part of the proposal, change it or stop there. Check the links to the agreed changes in Chat and [review or undo them](history.md#applying-and-undoing-edits).

## Customize a workspace

You can ask Codex to save a rule at any time or write it yourself. Choose **Show .space folder** in [Settings](workspace.md#settings) or **Search Space** to see your rules in **Files**.

| What you ask for | Where it applies |
| --- | --- |
| “Put today’s meeting notes in Travel just this once.” | This request only |
| “Always use YYYY-MM-DD in filenames.” | A workspace preference in `.space/instructions.md` |
| “Save this process for future meeting transcripts.” | A skill in `.space/skills/meeting-notes/SKILL.md` |

For a single film note, just ask for the original poster and sources. The [installed guidance](../../guidance/instructions.md) tells Codex to find requested web attachments, save them with [`downloadAttachment`](../architecture/tools.md#saving-a-web-attachment) and cite the source. It tells Codex to embed supported images and never execute downloaded files. A personal skill can specify your preferred film note layout.

For [GitHub project notes](codex.md#research-a-github-project), the core asks Codex to follow commit pages, cite key changes by date and report gaps. A personal skill can specify which headings to update or how to group milestones. Only the [VM configuration](../operations/README.md#github-through-codex) grants repository access. Keep the token out of guidance files.

An explicit request to remember a rule is enough. Space asks Codex to check for existing rules, add or revise them with `patch` and link the changes. If Codex notices a pattern on its own, it should offer to save it and wait for your agreement. These are instructions to the model. You can edit or undo changes like other Markdown edits.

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

## Working with Incoming

A [gallery skill](knowledge.md#choose-photos-for-a-gallery) can tell Codex how to choose photos, when to inspect originals and when to make smaller previews with an offline script. It can name the destination and describe the gallery layout. Adding files to [Incoming](workspace.md#temporary-files-in-incoming) alone never runs a skill.

**A cleanup instruction in an applicable skill authorizes permanent deletion without another prompt.** Omit it if you want to decide each time. For a shared result, specify that Codex must save and verify every selection and the result before clearing any processed input, including rejected photos. For independent work, clear only successful items. Ask for counts and reasons for skips.

For example, a skill can say “Combine the scans in date order. Check the page order, save the PDF in Reports and keep the originals.” Codex captures the input versions, builds the PDF and previews in a private folder and asks Space to keep just the PDF. If you request an update, Space checks the existing PDF too. A changed input or destination stops the save.

Codex lists inputs with `files` in inventory mode, reads bytes with `read` and can inspect a selected image with `prepare_image` followed by `view_image`. It marks completed inputs with `processed` at the verified revision. Listing a file or failing to read it does not count.

The main agent can use `create` for a new file or `replace` to update one at the same path. Both can save an original or a selected script result. Cleanup is a separate `cleanupIncoming` request. The [tools guide](../architecture/tools.md#working-through-a-folder) covers verification and retry.

## What Codex receives

[Diagram of each request](../architecture/c4/README.md#what-codex-receives-on-each-attempt) · [Diagram of on-demand reads](../architecture/c4/README.md#what-codex-loads-on-demand)

Space sends its [installed core](../../guidance/instructions.md) as developer instructions on each attempt. The request carries your message, its [context](codex.md#context-at-send-time), any workspace preferences and a skill catalog. Your preferences supplement the core. An empty or missing preferences file leaves the core in effect.

The catalog lists each skill’s folder name and path. Space checks the first 4 KiB for a summary of up to 240 characters. It uses the single-line `description:` field between the `---` lines above or falls back to a leading `# Title`. Both are optional. Keep secrets out of instructions and skills.

Codex uses `read` for the skills it needs and can request [tool details](../architecture/tools.md) by action name. When creating a view, it can read the [SDK guide](../../sdk/README.md) at `/sdk/README.md`. The [gallery](../../sdk/recipes/gallery/view.js) shows how to follow a folder and open a photo. The [expense editor](../../sdk/recipes/expenses/view.js) follows a CSV file and saves several fields together.

A workflow can ask Codex to read and update `Data/Expenses.csv` as text with `read` and `patch`, or replace the whole file with `replace`. Codex and [custom views](views.md#work-with-csv-data) can use `csv` and `editCsv` to work with records. Ask for changes to one record together to get a single undo step. The core asks Codex to start [CSV file links](workspace.md#link-files-from-csv) with `./` or `../`.

Try “Which records use this cover?” or “Find broken links in Travel/Trips.csv.” Codex can [check CSV links](../architecture/tools.md#editing-csv-files) and report the table, row and column, including when a view is closed.

**Retry** uses current guidance with the original request, completed changes and their undo states. Personal rules cannot grant new tool permissions or bypass history for saved files. You can [undo a deletion](workspace.md#deletion-and-recovery) even if Codex removed an instruction or skill.
