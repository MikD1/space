# Building a personal knowledge base

Start with materials you select. The built-in [skills](skills.md) guide Codex through two different jobs. Ask it to create linked notes from originals you want to keep, or to move incoming files into an existing collection.

## First pass through existing materials

1. Put selected notes, text files, exports or PDFs in the [workspace](workspace.md). Ordinary Markdown notes and tasks appear in search and task lists. A folder such as `.space/Sources/` keeps old notes out of those lists while leaving them available to Codex.
2. In [Chat](codex.md), ask “Review the travel files in `.space/Sources/`. Show me a sample structure before writing. Leave the originals in place.” Agree on the rules using examples from your own files.
3. Ask Codex to create linked notes. For example, a trip plan might link to `[[Places/Kyoto]]`. Check the [change card](history.md#applying-and-undoing-edits), the original files and any skipped items. After an interruption, a retry can check previously processed inputs against their current versions.
4. Keep sources you want to consult again. You decide whether to [delete anything](workspace.md#deletion-and-recovery) after review. Deleting a file leaves committed copies in Git history.

## ChatGPT exports

Place the exported conversation data in the workspace and tell Codex where to look. For example, “Find our discussion about Kyoto in the JSON export and collect the decisions in a note.” Keep the export so Codex can check details omitted from the summary.

Imported conversations stay outside **Chats**. New Markdown notes in ordinary folders appear in **Notes**.

## New materials

Collect incoming files in any folder. Adding files alone never starts an assignment. Ask “Organize everything in Inbox. Group receipts by year and ask about undated ones.” Codex can move files, repair links and update existing notes. Use [workspace instructions](skills.md#customize-a-workspace) to keep recurring rules.

## Check the sources

Ask “Why did we decide to take the train?” Codex can search earlier Space conversations, read the surrounding messages and check them against the current notes. The [retrieval skill](../../guidance/retrieval/SKILL.md) asks it to distinguish proposals from decisions and cite the evidence.

Follow a citation to a note, line or chat message. For a PDF, check the filename and page. You can ask Codex to read the [original](notes.md#attachments-and-images) again. Space extracts text from PDFs and UTF-8 files. Photos and scanned pages without a text layer need separate transcription.

[Space overview](README.md) · [Search](search.md) · [How Codex reads a folder](../architecture/tools.md#working-through-a-folder)
