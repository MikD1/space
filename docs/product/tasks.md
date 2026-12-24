# Tasks

Write one task per line in a [Markdown note](notes.md) such as `Projects/Apartment.md`. Checking a task in any view updates the same source line.

```markdown
### Kitchen
- [x] Measure the dishwasher opening
- [ ] Choose a faucet 📅 2026-12-25
- [ ] Compare tiles
```

All three tasks belong to the nearest preceding heading, “Kitchen”. Tasks without a heading also count. The task list skips fenced code examples, saved view files and notes under `.space`.

## Due dates and completion

- `[ ]` means open. Both `[x]` and `[X]` mean completed. Clear the checkbox to reopen a task.
- End the line with `📅 YYYY-MM-DD` to set a due date. Invalid dates and dates inside the description remain ordinary text.
- In reading mode or **Tasks**, use the calendar to set, change or remove the date. **Postpone one day** adds one calendar day to the existing due date of an open task.

Completing a task preserves its date. Changing the date preserves the checkbox. Use [Undo or Redo](history.md) to reverse or repeat a change.

## Built-in Tasks view

In **Search Space**, select **Views** and open **Tasks**. The list starts with open tasks due today across the workspace, grouped by note. Select the date in the heading to change the period.

| Control | Choices |
| --- | --- |
| Source | Entire workspace or a folder and its subfolders |
| Due date | Today, Tomorrow, Any date (including undated tasks), No due date |
| Status | Open, Completed, All tasks |
| Group by | Note, Due date, Heading |

If two notes share a name, their group titles include the folder. The count covers loaded tasks. A trailing `+` means more results are available or indexing is incomplete. Use **Load more tasks** for the next page or **Show all tasks** to reset an empty list.

Select a task's text to highlight its line in the note. **Back** restores the list, filters and scroll position. Postponing a task due today removes it from **Today** and puts it in **Tomorrow**.

[Save the view](views.md#saving-a-view) to reuse your filters. **Today** and **Tomorrow** follow the browser's calendar. Space recalculates both on opening, at local midnight and after reconnecting.

## Custom task overview

Open **Task overview** from **Views** in **Search Space**. The default **Source** is `Projects`. Each page shows up to 100 open tasks twice, first by period and then by project note. The periods are **Today**, **Later this week** (through Sunday) and **Other times**.

Complete “Choose a faucet” in either group. Both entries disappear and one undo brings them back. Choose **Save view** to keep this overview under its suggested name, `@1. Open`, or pick your own.

[Space overview](README.md) · [Custom views](views.md) · [Task actions for Codex](../architecture/tools.md)
