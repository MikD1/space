# Working with files in Space

Agreed product scope · [Technical design](design.md)

## One way to work with files

People, views and agents work with the same files. Space can list files, read their contents, create, replace, move, rename and delete them. The file format determines what an editor can do with the contents. Space checks who requested each action and protects changes made by others.

People use the editors, **Files** and actions in views. An invoice view can offer a button to save a report without Codex. Uploading or replacing files from a device through **Files** is outside this scope.

Space has one supported file contract across the core, API and SDK. The [implementation requirements](design.md#one-supported-contract) also apply to examples, tests and documentation.

## Save the result of a script

1. Put scans in the root `Incoming/` folder and ask Codex to combine them into a PDF. You can preview the inputs read-only.
2. An offline script builds the PDF and thumbnails in private storage for this attempt. Codex checks the page order and selects the PDF. Only the agent works with the intermediate files.
3. Codex asks Space to save the PDF. It can also keep copies of selected originals on request. The saved files remain available after the attempt ends and the thumbnails are gone.
4. To add another scan, ask Codex to update the PDF. Space replaces the file at the same path, so links keep working.

If a selected scan changes during processing, Space rejects the dependent save and keeps the inputs. If another editor updates the PDF, Space preserves that edit and reports a conflict. After an interruption, **Retry** checks which changes succeeded and which were undone. Codex can rebuild missing results.

## Read files from a view

Built-in and custom views can read any ordinary file as soon as they open, including when Space restores a tab or loads updated view code. No access prompt or prior click is required. An invoice view can read PDFs in a folder and extract totals if it has a suitable reader. It can open the PDF in Space for the user to check.

A view can read the bytes of a file even if Space cannot preview its format. General access excludes the root `Incoming/` and `.space/` trees, Git internals, saved view settings and private script files. A view can display a supported shared image or open a known attachment through dedicated controls.

## Move a photo from a gallery

Choose **Move to** in **Files**, use a move action in a gallery or ask Codex to move the photo. The gallery can offer the same action to Codex. Space checks the source and destination, moves the file and repairs verified links in notes and CSV tables. The gallery refreshes. One **Undo** reverses the move and its repairs together. If the photo has changed or the destination is occupied, the files and links stay untouched.

Renaming follows the same rules as moving. Deleting a file leaves references to it in place. Space asks for confirmation on a manual deletion. Codex can delete without confirmation after Space verifies that it can restore the file. The same rules apply to deletions invoked through a view.

## Edit or replace a file

Checking a task changes its line in Markdown. Editing a heading follows the [filename rules](docs/product/notes.md#filenames-and-headings). You can correct a fare in a CSV table or its source text. A view or Codex can correct the same record. If you save a different fare first, Space rejects an edit based on the earlier version.

For whole files, including binary files, the caller chooses one of two actions.

| Action | Required condition | Result |
| --- | --- | --- |
| Create | The destination is unused. | A new file appears. A name collision leaves the other file intact. |
| Replace | The caller targets the version it inspected and Space can undo the change. | The contents change at the same path, even for Markdown with a different heading. |

Space supplies version information automatically. If the destination changed, disappeared or has a conflicting draft, Space rejects the replacement. The caller can inspect the latest contents and try again. A failed create never becomes a replacement automatically.

## Safeguards

- Scripts run offline with read-only workspace access. Only the main agent can ask Space to save a script result. Stopping an attempt revokes its access.
- Views run without direct network or filesystem access. Opening or refreshing a view cannot change files. Each write requires a user interaction or a specific action invoked by the agent.
- Permanent content changes have visible history and **Undo**. Only selected results enter Git as workspace files. Temporary files stay outside Git.
- Saving leaves the inputs in place. A separate cleanup instruction from the user or an applicable workspace skill authorizes permanent deletion of verified, processed inputs without Undo. If a shared result fails verification, keep all its inputs for retry.
