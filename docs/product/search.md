# Search and command overlay

Open **Search Space** with the magnifying glass to the right of the tabs, `Ctrl+K` or `Cmd+K`. Start typing to see local matches. **All** shows commands, notes, chat messages and CSV records. Choose a filter to narrow the results or press `Esc` to close.

Outside **Views**, **Ask Codex** is selected first. Typing stays local. To open a local result, click it or use the arrow keys to select it before pressing `Enter`. Pressing `Enter` on **Ask Codex** with a nonempty prompt starts a [one-off request](codex.md#one-off-requests) if connected, or offers to connect. Set the [model and reasoning](codex.md#choose-a-model) for these requests under **Search Space** in **Settings**. The conversation open in Chat has no effect on this choice.

| Filter | What you can do |
| --- | --- |
| **Views** | Find [built-in and custom views](views.md) by name. Views appear only here, even when you have saved several files. Press Enter to open the selected view. |
| **Commands** | Open [Change history](history.md), show or hide either side panel or reveal the `.space` folder. |
| **Notes** | Search titles and Markdown text. Title matches come first. Open a passage to highlight it. Hold `Ctrl` or `Cmd` to open a note in a new tab. |
| **Chats** | Open a matching message in [Chat](codex.md#chat-history). Move between matches on this page with the arrows. **Results** restores the query, filter and selected row. |
| **CSV** | Search data cells and [open a matching record](#find-a-csv-record) in its table. |

## Find a CSV record

Search for a city in **All**, or choose **CSV** to see only table results. Each result shows the filename, row number and part of the row with the match highlighted. Check the nearby dates to distinguish two visits to the same city.

Select a result to scroll to the first matching cell. Space highlights the cell without editing it. Hold `Ctrl` or `Cmd` to open a new tab. If the file changed, choose again from the refreshed results. If you have unsaved edits, finish them first.

Search covers saved [CSV tables](workspace.md#edit-csv-files) without any view setup. The query must match within a data cell. Headers are excluded. Several hits in one record give one result, even if a cell spans multiple lines. Identical records on different rows appear separately.

## What search covers

Space matches text without regard to case and treats Cyrillic `ё` and `е` alike. Use up to 256 characters for local search. **Next** and **Previous** page through matches. Ask Codex explicitly to investigate different phrasings.

Search skips the root [`Incoming/`](workspace.md#temporary-files-in-incoming), including Markdown and CSV. Note results also exclude `.space` and saved view settings. **Chats** searches message text, including any filenames mentioned, even with Codex disconnected. PDFs, images and other raw exports stay outside the index. [Open a file](workspace.md#read-files) to inspect it directly or ask Codex to read the original.

While the index builds, search and [task lists](tasks.md) can show incomplete results. They refresh automatically. If Space identifies unreadable files, correct the problem and choose **Retry**. If a selected result has changed on disk, search again.

[Space overview](README.md) · [Search troubleshooting](../operations/README.md#search-and-saved-tasks)
