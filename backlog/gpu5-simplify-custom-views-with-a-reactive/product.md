# Simpler custom views in Space

Agreed scope for the first set of improvements to the [current view SDK](../../sdk/README.md). The examples below describe planned behavior.

A view author chooses the sources, defines the calculations and builds the layout. The SDK handles loading, updates, common controls and preparing edits. Space checks the requested changes, applies them and records them in history. Space ships one current SDK and API. Supporting old versions is outside this scope.

## Compose a view

The first version adds five optional controls to the SDK. Authors can combine them with their own HTML and styles.

| Control | Example |
| --- | --- |
| Tabs | Switch between the map, timeline and statistics in Travel. |
| Segmented buttons | Choose a currency in Finance or a reading status in Media Library. |
| Search field | Enter a query across books, series and films. The view decides what matches. |
| Filters | Narrow the Health history by year and record type. |
| Cover | Show a local image in a book card or trip timeline. |

The view still defines its layout, charts, maps and calculations. Generated tables and forms are outside the first version.

## Keep an open view up to date

The SDK runs the initial load and tracks the files the view reads and the folders it queries. The author defines how to load and display the data once. The SDK manages the subscription and discards late results and errors from superseded loads.

- **Health** queries a folder of records. Adding a note updates the list and loads the new note. Editing one note refreshes its content. Removing a note or moving it out of the folder removes it from the list. Editing an unrelated note leaves the records alone.
- **Media Library** reads its tables and displays local covers. Replacing a displayed cover updates the image even if the table has not changed.
- **Finance** reads five tables. Editing one table refreshes the calculations that use it without rereading the four unchanged tables.

The same rules apply after undo and redo. Refreshing a view never saves an edit or discards an open draft.

## Load notes and tasks from a folder

Health can request notes under its records folder, including subfolders, and ask for text when it needs to search inside the notes. It can also request tasks across the Health folder. The SDK handles reading the selected notes and fetching successive pages of tasks. The view decides which records to group, how to search them and how many tasks to display.

Keep usable results visible when a source fails. Identify unreadable notes and report incomplete task results while indexing is in progress or files were skipped. An empty partial result must not imply that there are no tasks.

## Use CSV columns by name

The SDK reads and edits columns by exact header name. A view can open a table with `Space.csv.open(path)` and read fields such as `book.title`. A missing column returns `undefined`. An empty cell in an existing column returns `''`.

For an early check, pass an optional list of required names in the same call. For example, Media Library can require the `title` and `author` columns and still open a table without `cover`.

```js
const books = await Space.csv.open(path, {required: ['title', 'author']})
```

If a required name is missing or repeated, the SDK stops loading that table and reports the file and column name. No schema declaration is needed in `view.md` or a separate file.

Column order and extra columns do not matter. For example, Travel can still find `cover` after the user moves it or inserts `rating` before it. An edit changes only the named fields and preserves the other columns.

## Follow links from a CSV record

Media Library and Travel use the same SDK helper to resolve a [CSV file link](../../docs/product/workspace.md#link-files-from-csv) from the table's folder. In `Travel/Trips.csv`, the value `./Covers/Paris #1.webp` resolves to `Travel/Covers/Paris #1.webp`. The same rule works for a linked trip note. Only explicit `./` and `../` paths qualify.

Resolving a path does not guarantee that the file exists. A card can show a fallback for an empty cover field. If a link is invalid or its target is unavailable, keep the card visible and explain the problem. Independent sources remain usable. For example, Travel can show the timeline even when it cannot load the coordinates table.

## Save changes to one CSV row

In Finance, change both the deposit and cash amounts in an existing record. Choose **Save** once. Space applies both changes together to the original row, even if the view has sorted or filtered the table. The balance never reflects a partially saved form.

The SDK keeps the original row position and file revision with the record. It prepares the exact edit for the view's own Save button and enables it only when the action is ready. Space verifies the revision and applies all changed fields as [one authorized action](../../sdk/README.md#named-operations). The save creates one entry in **Change history**. One **Undo** restores both amounts together.

If the CSV has changed since the form was opened, Space rejects the entire edit. The form keeps the entered values, warns that the table has changed and disables saving until the user reviews the current record. The view must never retry the edit automatically against a newer file revision. A change to an unrelated file leaves the form usable.

## What Space needs to provide

The SDK can use existing reads for named columns, CSV paths, collections and controls. Two behaviors need support from Space.

- Provide enough information about which sources changed for the SDK to reuse unchanged data and notice folder membership changes.
- Extend the [CSV editing API](../../sdk/README.md#csv-files) to update several fields of one existing row in a single operation. Editing multiple rows or changing headers stays outside this scope.
