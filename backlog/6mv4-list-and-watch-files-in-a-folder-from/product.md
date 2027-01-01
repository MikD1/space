# Use a folder as a source for a custom view

## Follow a collection

Save photos in `Travel/Italy` and ask Codex to create a gallery of the images in that folder. The gallery discovers files directly, including photos with no links from notes. It needs no CSV, index note or ongoing Codex session. The author of the custom view chooses the layout, filters and order.

The same source can power a document list or a mixed collection. A view can filter or sort files by name, workspace path, file type, size and last modification time. It can include subfolders or limit the collection to direct children. Two files with the same name in different subfolders remain distinct.

Keep the open view current when someone adds, replaces, renames, moves or removes a file. Undo and Redo have the same effect on the collection. Reopening the view shows the current folder. Listing files and refreshing the gallery leave the workspace and its history unchanged.

## Choose the source

Use an ordinary workspace folder. Notes, CSV tables, photos, PDFs and files with unfamiliar extensions can appear together. The view decides which ones to show. Moving the source folder within Space updates its saved location.

Keep temporary inputs in the root `Incoming/`, saved view definitions, Git files and the `.space/` tree out of folder listings. A view can still display a supported image in `.space/attachments/` if it already has the path.

## Browse the gallery

Read file details first and load images for the displayed page. If a photo cannot be displayed, keep its filename visible and explain the problem. Keep the rest of the gallery usable. Distinguish an empty collection from a missing folder or an incomplete listing.

Select a photo to open its original in Space. In a document list, open a PDF, a text file or the details of an unsupported file in the same way. Use Back to return to the collection or hold Ctrl or Cmd while clicking to open a separate tab.
