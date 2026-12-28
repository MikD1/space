# Work with CSV files in Space

Keep data in ordinary `.csv` files in the workspace. A custom [view](../../docs/product/views.md) reads records from the file and writes changes back to that same file. The user can also open the CSV in a regular Space tab and edit it directly.

## Edit a CSV file

Open a CSV from **Files** or a local link. The tab starts with the table. A click edits a cell. No cell, row or column is highlighted on opening. While editing a cell, the text cursor and a subtle background show where typing goes. Keep the ordinary grid lines around the cell.

Use **Add row** below the table or the plus at the end of the header to add a column. Open a row number or column header to insert or delete a row or column. The header menu also lets you rename the column. Adding a column such as `Category` gives every existing row an empty cell. The table has no bottom status bar.

Use the same control as in a note. The pencil opens the CSV source for editing, including separators and quotes. The open book returns to the table. Both modes show the same file. Switching modes keeps the edits.

## Use the same data in a view and a file

Open a view based on `Data/Expenses.csv`. Filter the list to show travel expenses and sort by amount. Correct the train fare in the view, then open the CSV from **Files**. The original train record has the new amount. The other records and their order are unchanged. Correct a value in the file and return to the view. The view reflects the correction.

Views can edit cells, add records and delete records. They cannot change the columns or replace the entire file. If the file changed after the view read it, Space rejects the stale edit and asks the user to refresh before trying again.

Opening or refreshing a view leaves the file untouched. As with other [view actions](../../docs/product/views.md#what-runs-when-you-open-a-view), an edit needs an explicit interaction or a specific Codex action. The change appears in [Change history](../../docs/product/history.md) and can be undone.

## Work with Codex

Codex can read and edit the CSV as UTF-8 text through the existing Space text tools. For example, ask it to add a column to the file. The change uses the same revision checks and history as other text edits.
