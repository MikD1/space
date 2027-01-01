# Write and link notes

Create a note in [Files](workspace.md#file-browser) to start with a blank Markdown editor. Existing notes open in reading mode. Use **Edit Markdown** and **Read note** to switch modes. Tabs showing the same note share its text and keep their own positions.

In reading mode, follow links, view [diagrams](#mermaid-diagrams), select a passage for [Codex](codex.md) or change [tasks](tasks.md) and due dates directly. Code examples and raw HTML stay inert.

## Save and resolve conflicts

Space saves the file quietly after a second of inactivity and about every two seconds during continuous typing. Leaving the editor or pressing `Ctrl+S` or `Cmd+S` writes the current text immediately. Search and other windows can see saved text before it enters [Change history](history.md).

During a long edit, Space records one version every five minutes. Opening another document, switching to reading mode or closing the active Space tab records any remaining changes. Clicking into Chat and returning to the editor keeps the same edit going. If you type and remove a paragraph before the next version, the paragraph stays out of history.

If saving fails, keep the window open and use **Retry**. During a disconnection, the newest text may still be in the browser. Wait for reconnection and resolve any warning before reloading. A message about delayed history means the file is on disk and still needs its Git version.

If the file changed on disk, choose **Compare**. Copy any text you need from both versions before choosing **Discard draft** or **Save draft over disk**. The second option is available only if the file still exists. See [change history](history.md) to inspect earlier saved versions.

## Filenames and headings

These rules apply to editing and renaming a note. [Replacing the entire file](workspace.md#create-or-replace-a-file) keeps its path even if the new heading differs.

Space keeps the first level-one heading and filename in sync if they previously matched. For example, renaming `Apartment.md` in **Files** updates `# Apartment`. Editing that heading renames the file when you leave the line or save. Independent headings and code blocks stay unchanged. [Personal instructions and skills](skills.md#customize-a-workspace) have fixed filenames. Their headings are independent.

Names must be nonempty and unique in the folder, ignoring case. A leading dot and the characters `\ / : * ? " < > |` are invalid. The `.view.md` suffix is reserved for saved views.

While you edit a matching heading, autosave keeps the accepted heading and saves other changes. If the proposed name is invalid or taken, `Enter` and `Tab` keep you on the line. Press `Esc` or leave the line to restore just the heading.

## Internal note links

Type `[[` and part of a name. Check the folder and text preview, use the arrows to select a suggestion and press `Enter`. Space inserts the full path from the workspace root without `.md`.

For example, `[[Projects/Apartment]]` appears as “Apartment” and opens `Projects/Apartment.md`. A bare `[[Apartment]]` points only to `Apartment.md` at the root. If that file is missing, the link stays unresolved.

Use [Knowledge Graph](views.md#knowledge-graph) to see which notes link here. Open **Links** and select a note to read each mention. Ordinary Markdown links resolve relative to the source file. Each use of a reference link counts separately. Plain text, image destinations and code examples create no backlinks.

When you move or rename a file or folder in Space, verified links, image paths, saved view sources, tabs and chat citations follow the move. Unresolved links and original quotations stay as written. One **Undo** reverses the move, any synchronized heading change and the link repairs together.

## Mermaid diagrams

Put a [Mermaid](https://mermaid.js.org/intro/syntax-reference.html) diagram in a fenced code block labeled `mermaid`. For example, paste this into **Edit Markdown** and choose **Read note**.

````markdown
```mermaid
flowchart LR
  Draft --> Review
  Review -->|Approved| Publish
  Review -->|Revise| Draft
```
````

Space draws the diagram offline. Select a wide diagram to see it at full size and scroll sideways. Select it again to fit the note. The automatic theme follows the light reader. Explicit dark themes get a dark background. Links and actions inside the diagram are inactive. External icon packs are unavailable.

Use **Edit Markdown** to change the source. The note stores only the Markdown. Search matches and links to lines inside a diagram open the text in the editor.

If a diagram cannot render, its block shows the source with an error message. Check the indicated line for syntax errors. Split large diagrams if they exceed 50,000 characters or take longer than five seconds to render.

## Attachments and images

Paste a screenshot or drop an image from your computer into the editor. Space saves a copy in `.space/attachments/YYYY-MM/` using the current month in your browser. The folder starts hidden. If the name is taken, Space adds a number. Drag a saved image from **Files** to reuse it in place. To link or embed a [temporary input](workspace.md#temporary-files-in-incoming), save a copy outside `Incoming/` first.

You can also [ask Codex for a web attachment](codex.md#search-the-web-analyze-files-and-work-with-images) when creating or editing a note. Downloads use the same monthly folders and naming rules. A web link by itself leaves no local copy. Reading mode only shows images saved in your workspace.

For example, a note in `Projects/` can contain `![Whiteboard](../.space/attachments/2026-12/board.jpg)`. Reading mode displays local PNG, JPEG, GIF, WebP, AVIF and BMP images even when the folder is hidden.

Removing the link leaves the image on disk. To reuse or delete the file, turn on [Show .space folder](workspace.md#settings) and expand `attachments` and the month. When copying the workspace, include `.space` so the images travel with your notes.

Use a regular link such as `[Map](../Maps/Route.png)` or `[Expenses](Costs.csv)` to [open the file](workspace.md#read-files) in the tab. An embedded image with a leading `!` stays in the note. Links to files in `.space/attachments/` work while the folder is hidden.

Use `[Ticket](Ticket.pdf#page=2)` to open the second page of a PDF in the same folder. Count from the first page, even if the printed page numbers start later. Space preserves the page number when it repairs links after a move. A missing file or invalid page is marked as unavailable. Undoing a note edit leaves the attachment intact.

[Space overview](README.md) · [Workspace and files](workspace.md)
