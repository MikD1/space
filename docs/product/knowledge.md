# Building a personal knowledge base

Choose which materials belong in your collection. Use ordinary folders for files you want in Git. For a large batch you keep elsewhere, put temporary copies in [Incoming](workspace.md#temporary-files-in-incoming).

## First pass through existing materials

1. Put selected notes, text files, exports or PDFs in the [workspace](workspace.md). Ordinary Markdown notes and tasks appear in search and task lists. A folder such as `.space/Sources/` keeps old notes out of those lists while leaving them available to Codex.
2. In [Chat](codex.md), ask “Review the travel files in `.space/Sources/`. Show me a sample structure before writing. Leave the originals in place.” Agree on the rules using examples from your own files.
3. Ask Codex to create linked notes. For example, a trip plan might link to `[[Places/Kyoto]]`. Check the [change card](history.md#applying-and-undoing-edits), the original files and any skipped items. After an interruption, a retry can check previously processed inputs against their current versions.
4. Keep sources you want to consult again. Deleting a saved file leaves committed copies in Git history.

## Combine scans into a PDF

Put copies of the pages in `Incoming/May/`. You can [preview the scans read-only](workspace.md#temporary-files-in-incoming) before asking Codex in Chat.

> Combine these scans in filename order. Check that the pages are upright and save only the PDF as Reports/May.pdf. Leave the scans in place.

An offline script can prepare thumbnails, rotate pages and assemble a PDF in private storage. Codex checks the order and selects the PDF to save. You can also ask for copies of selected originals. The saved files remain after the thumbnails are gone.

Open the PDF and check its pages. If another scan arrives, ask Codex to rebuild the report and [replace it at the same path](workspace.md#create-or-replace-a-file). Existing links still open the report. [Undo](history.md) restores the previous PDF.

Space checks the scans Codex identified as inputs and the report it intends to replace. If any of them change during processing, Space rejects the save and preserves the newer files. After an interruption, [**Retry**](codex.md#long-running-assignments) checks which changes succeeded or were undone. Codex can rebuild missing results.

Saving leaves the scans in place. [Permanent cleanup](workspace.md#temporary-files-in-incoming) needs a separate instruction. If Space cannot verify the saved report, all its scans stay in Incoming.

## Choose photos for a gallery

If you already have the photos you want, keep them in an ordinary folder and [create a gallery that follows it](views.md#follow-files-in-a-folder). For a selection from a larger shoot, use temporary copies first.

Copy the event photos into `Incoming/Birthday/` on disk. Keep separate originals. Open **Chat** and try this request.

> Review all 300 photos in Incoming/Birthday. Pick 30 that tell the story of the day. Save them in Events/Birthday/Photos and make a gallery in Events/Birthday/Gallery.md. Tell me what you skipped.

Codex can inspect originals or use an offline script to prepare previews. [Images it views reach the model](codex.md#search-the-web-analyze-files-and-work-with-images). The Markdown gallery should link only to saved copies. For a gallery that also picks up later additions, ask for a custom view of `Events/Birthday/Photos`. Review the [changes](history.md#applying-and-undoing-edits), open a few originals and check the counts. With no cleanup instruction, all 300 inputs remain.

For permanent cleanup, add “After saving and verifying the gallery and every selection, clear all processed inputs.” A [skill](skills.md#working-with-incoming) can give the same instruction. If saving or verification fails, the set stays available for retry. If all 300 were processed and the gallery and copies verified, Codex can remove all 300 inputs, including the 270 it left out. A file it could not process stays in Incoming. Undoing the gallery or saved photos cannot bring the inputs back.

## ChatGPT exports

Place the exported conversation data in the workspace and tell Codex where to look. For example, “Find our discussion about Kyoto in the JSON export and collect the decisions in a note.” Keep the export so Codex can check details omitted from the summary.

Imported conversations stay outside **Chats**. New Markdown notes in ordinary folders appear in **Notes**.

## New materials

Collect files you want to keep in an ordinary folder. Adding files alone never starts an assignment. Ask “Organize everything in Inbox. Group receipts by year and ask about undated ones.” Codex can move files, repair links and update existing notes. To reuse this process, ask “Save this as my [receipt sorting skill](skills.md#customize-a-workspace).”

## Check the sources

Ask “Why did we decide to take the train? Separate suggestions from decisions and link the messages.” Codex can search earlier Space conversations, read the surrounding messages and check them against the current notes.

Follow a citation to a note, line, chat message or [PDF page](notes.md#attachments-and-images). Open the original in Space even while Codex is disconnected. You can also ask Codex to read it again. Its document tool extracts text from PDFs and UTF-8 files. Photos and scanned pages without a text layer need separate transcription.

[Space overview](README.md) · [Search](search.md) · [How Codex reads a folder](../architecture/tools.md#working-through-a-folder)
