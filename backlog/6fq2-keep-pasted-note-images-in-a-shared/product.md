# Images in Space notes

Keep **Files** tidy when people paste screenshots or drop images into a note.

## Insert an image

Paste a screenshot or drag an image from the computer into the Markdown editor. Space saves a copy in `.space/attachments/`, grouped by month of insertion. Five screenshots named `image.png` produce five working references without overwriting previous images or adding rows to the default file tree. Turn on **Show .space folder** to find them by month.

The editor inserts a standard Markdown image link relative to the note. Reading mode displays the image offline. The folder travels with the workspace and its Git history. Copying a project folder alone can leave its images behind.

## Keep existing files usable

Keep the [existing behavior](../../docs/product/notes.md#attachments-and-images) for images dragged from **Files**. The note links to the original in place without creating a copy.

Moving a note in Space updates its relative paths. Removing a reference leaves the file available to other notes. Deleting a file still requires confirmation.

## Scope

This change covers new images inserted into the note editor. It adds no attachment browser, gallery, export, automatic cleanup or migration of existing images.
