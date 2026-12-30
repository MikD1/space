# Find CSV records and keep file links working

Space · Agreed scope for the first version

People who use CSV files as sources for [custom views](../../docs/product/views.md#work-with-csv-data) can find individual records and keep paths to notes and attachments up to date. Search and link tracking work on the saved tables, independently of any views.

## Find a record

Search for a city in [Search Space](../../docs/product/search.md). **All** includes matching records from both `Trips.csv` and `Places.csv`. The **CSV** filter limits the results to table records. For each match, show the file, row number and a short excerpt with the matching value and nearby fields. Dates help distinguish two trips to the same place.

Search the values of data cells using the same text matching rules as notes. A record appears once even when several cells match or one cell spans multiple lines. Two identical records on different rows appear separately.

Open a result to scroll the [table](../../docs/product/workspace.md#edit-csv-files) to the first matching cell and highlight it without starting an edit. Opening a result leaves Chat and Ask Codex drafts unchanged. There is no action to attach a row to a prompt.

A row number only identifies a record in that version of the file. If the saved file changed, refresh the results and ask the user to choose again. If an open draft differs from the search result's version, preserve the draft and let the user finish editing before searching again. Never highlight a different record at the old position.

Search and link tracking cover ordinary CSV files that Space can open as tables. Report skipped files in the existing search and Codex coverage information so users can tell when a check is incomplete.

## Link a file from a cell

Put a single relative path in the whole cell, starting with `./` or `../`. Resolve it from the folder containing the CSV. Use the literal filename, including its extension, spaces and any `#` characters. This works in any data column without changing its header or configuring a view. Paths must stay inside the workspace and respect existing file access rules.

| Value in `Travel/Trips.csv` | Meaning |
| --- | --- |
| `./Trips/2025/Example.md` | A link to `Travel/Trips/2025/Example.md` |
| `../.space/attachments/2026-12/Example.webp` | A link to a cover image in the workspace |
| `Trips/2025/Example.md` or `Country / City` | Ordinary text |
| Empty cell | No link |

To turn an existing plain path such as `Trips/2025/Example.md` into a link, add `./` at the start. Space leaves existing plain paths untouched.

Click a cell to edit it. Hold `Ctrl` (`Cmd` on macOS) and click a linked cell to open the note or attachment in a new tab. The table stays open at the same row. If the file is unavailable, report the problem and leave the cell unchanged.

## Keep links working

- When you move or rename a linked file, the CSV or a parent folder in Space, verified paths stay relative to the table and keep an explicit `./` or `../` prefix. Unrelated cells stay unchanged. One **Undo** reverses the move and repairs together.
- The folder rename count and [deletion warning](../../docs/product/workspace.md#deletion-and-recovery) include referring tables. For example, before deleting a cover from **Files**, you see `Travel/Trips.csv` among the affected files.
- Ask [Codex](../../docs/architecture/tools.md#editing-csv-files) which records use a cover or which links in a table have missing targets. Codex can identify the source table, row and column even when no view is open. Leave unresolved paths intact so the user can correct them.

Keep the [Knowledge Graph](../../docs/product/views.md#knowledge-graph) focused on notes. The first version adds no separate backlink controls or panels.

## Show images in custom views

A view can request a supported local image directly by its workspace path. This includes images in ordinary folders and in `.space/attachments/`. Other `.space` paths, protected files and paths outside the workspace stay inaccessible. The view can display an image even if no note or CSV links to it.

For example, the travel view can resolve a relative `cover` value from the folder containing `Trips.csv` and show the image on a trip card with no note. A missing image leaves the trip details visible. The image request takes the path alone.

Displaying an image creates no backlink. An explicit link saved in the CSV is what lets Space track the cover when the file moves.

## Codex guidance

Keep one sentence beside the Markdown link rule in the [installed instructions](../../guidance/instructions.md) so it applies to both text and table edits.

> Prefix CSV file links with `./` or `../`.
