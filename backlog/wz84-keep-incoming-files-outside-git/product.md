# Incoming files in Space

Space · Agreed scope for the first version

## Goal

Use `Incoming/` at the workspace root to give Codex temporary copies of files of any kind. Keep originals separately. Only the chosen copies and the work produced from them belong in the permanent collection. Selecting photos for an event is one example.

## Bring files into Space

Put files or folders in `Incoming/` on disk. **Files** marks the folder as temporary. Its contents stay out of search and task lists. A Git clone omits these files. A full directory backup includes them. Adding files alone starts no model work.

Space excludes the root `Incoming/` directory from automatic Git commits before the first scan and on every subsequent change. A folder such as `Events/Incoming/` remains an ordinary folder. If Git already tracks files under the root `Incoming/`, Space flags the conflict and keeps permanent deletion disabled there. No migration, history rewrite or compatibility mode is required.

Codex can list and read any number of ordinary files of any size or format. Space sets no fixed file count, input size, total byte allowance per attempt or extension list for this access. A listing can span multiple pages. Scripts can stream a file or read parts of it without fitting the whole file in memory or a model request.

## Process and keep the results

The request, workspace skill or agent script determines how to process the files. A script can make previews if needed and let Codex inspect them without first saving them in Git. A different workflow might inspect originals, extract text or compute a summary. Space prescribes no thumbnail generation, contact sheet layout or selection algorithm.

Reading bytes does not guarantee that the installed software can interpret every format or that a model can accept every file directly. If a file cannot be interpreted, report the gap. A file that could not be processed remains available.

Codex can copy selected files into ordinary workspace folders. A copy preserves the source bytes and has the usual Git history and Undo. Temporary previews and processing records stay out of Git. [Images viewed by Codex](../../docs/product/codex.md#search-the-web-analyze-files-and-work-with-images) reach the model. [Chat text](../../docs/product/workspace.md#inside-the-workspace-folder) still travels with the repository.

## Permanent cleanup

When the request or an applicable workspace skill calls for cleanup, Codex can permanently delete processed files from `Incoming/` without another prompt, including files it decided to leave out. There is no trash, Git version or Undo for these deletions. The exception applies only to temporary copies. Files saved elsewhere retain the usual [history and recovery rules](../../docs/product/history.md).

Cleanup is a separate action. Copying alone leaves the input in place. For a shared result such as a gallery, save and verify the result and all selected copies before clearing any inputs. If that step fails, keep the set for retry. For independent results, only the successfully processed inputs are eligible for cleanup.

Leave unreadable, unprocessed, changed and newly arrived files in place. After an interruption, a retry must never delete a replacement at a previously used path. Report what was kept, removed or skipped.

## Event gallery

1. Copy 300 photos into `Incoming/Birthday/`. Ask Codex to choose 30, create a gallery and clear the processed inputs. The numbers depend on the request.
2. Codex reviews the collection, copies the chosen photos to `Events/Birthday/Photos/` and creates the gallery using only the saved copies.
3. If all 300 files were processed and the result was saved successfully, Codex can delete all 300 temporary copies. The gallery still works. The other 270 photos and all temporary previews stay out of Git throughout.
4. Undoing the gallery or its saved copies cannot bring back the deleted inputs. The user can supply them again from the separate originals.

If the user simply asks for a gallery and no applicable skill calls for cleanup, all 300 temporary files remain available for another selection.

## Evidence before implementation

These offline checks describe Space at `7ba57e4`. See the [workspace guide](../../docs/product/workspace.md) for the released behavior.

- In a disposable workspace, Space listed 300 new files in a folder [excluded from Git](https://git-scm.com/docs/gitignore) before they arrived. After a manual copy and restart, Git contained only the 30 copied images. Exclusions do not cover files Git already tracks.
- In the [script sandbox](../../server/codex-sandbox.ts#L169), separate checks read both ends of a 12 GiB sparse test file and streamed all 12 GiB through a pipe. These checks cover reading an arbitrary file type. They do not measure throughput on real files, decoding, copying or model delivery. Today the script sees the workspace read-only, and [the CLI](../../server/codex-sandbox.ts#L88) cannot view files directly from the script's scratch directory.
- The [current deletion check](../../server/store.ts#L708) rejected an agent request to delete an ignored test file. The file stayed intact. The current action requires Git for recovery.
- [Folder listing](../../docs/architecture/tools.md#working-through-a-folder) returned 200 items and then 100. [Image preparation](../../server/agent-images.ts#L29) accepts JPEG, PNG, GIF and WebP up to 20 MiB each and 64 MiB total per attempt. It accepted 300 distinct synthetic PNGs of 100 KiB each. With 4 MiB files, it accepted 16 and rejected the seventeenth.
- A simulated assignment confirmed that marking a file as processed can put its path and revision in [Git commit metadata](../../server/assignment-files.ts#L170) even when Git ignores the file. [Chat text](../../docs/product/workspace.md#inside-the-workspace-folder) also travels with the repository.
- [Images Codex views reach the model](../../docs/product/codex.md#search-the-web-analyze-files-and-work-with-images). [Account usage](https://learn.chatgpt.com/docs/pricing) depends on the plan, model and context. The offline checks did not measure selection quality, latency or account usage on a real event.
