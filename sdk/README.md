# Space view API 1

In **Search Space**, open **Views**. Space ships two implementations. Both use the same isolated frame, API and file format as views you create. They work offline with the local service running.

| View | Try it with your own notes |
| --- | --- |
| [Tasks](examples/tasks/view.js) | Put `- [ ] Choose a faucet` in `Projects/Apartment.md`. Choose **Any date**, set **Source** to Projects and save **Renovation**. Change a due date and undo it. |
| [Knowledge Graph](examples/graph/view.js) | Write `Visit [[Places/Kyoto]]` in `Trip.md` and create `Places/Kyoto.md`. Choose Kyoto, open **Links** and follow a passage back to the trip. |

Opening a view leaves your files unchanged. **Save view** creates a settings file. Updates to Space apply to every saved variant of a built-in view. For an independent implementation, read either example and create a new view with your own ID.

For a custom view, start with [Watch data](#watch-data). List [files in a folder](#files-in-a-folder), [read or change a file](#read-or-change-a-file), read [notes and tasks](#notes-and-tasks) or work with [CSV columns by name](#csv-files). Add [controls](#optional-controls) as needed. The [expense editor](recipes/expenses/view.js) shows how to keep an open form separate from a changing list.

When a subscription refreshes a list, restore keyboard focus only if the same control and source item still exist. Identify a row by source path, revision and checkbox offset. Include the group if the row appears twice. A list position alone can refer to a different action after sorting.

## Write a view

For a new implementation, use `saveCustom` with a `.view.md` path, a fresh `implementation` ID, `settings`, `source` and an optional `icon`. The filename supplies the view name. For the ID, use 1–80 letters, digits, underscores or hyphens starting with a letter or digit. Space reserves `tasks`, `graph` and `history`.

Space saves the first variant together with four files under `.space/views/<id>/`.

- `view.md` holds the catalog name, API version, icon and defaults. The directory name gives the stable ID.
- `index.html` contains the body fragment.
- `styles.css` extends the [theme](theme.css).
- `view.js` runs as a classic browser script after the fragment is in place.

Built-in and custom views can read ordinary files on startup, after a tab restore and after a code update. They run in an isolated frame without direct network or filesystem access. File operations exclude root `Incoming/`, `.space/`, Git internals, saved views and filesystem links. A nested `Travel/Incoming/` is ordinary. To use a temporary input, save a copy in an ordinary folder first. Shared images and known attachments have [dedicated controls](#reads).

Each tab has its own `window.Space`. Use the bridge for reads and actions and DOM text nodes for workspace text. Keep credentials, confirmations and application controls outside the frame.

The catalog and tabs recognize `panels-top-left`, `square-check-big`, `network`, `book-open`, `calendar`, `layout-grid`, `map`, `chart-column` and `star`. An unknown icon uses the default.

For example, use the following `.space/views/library/view.md` to open a reading list from **Views**.

```markdown
# Library

- API: 1
- Icon: book-open
- Settings: {"source":"Books/Reading List.md","filter":"All","sort":"Title"}
```

A variant such as `Want to Read.view.md` takes its name from the filename and uses its own settings. Space can repair root-relative paths in `settings.source`, `settings.folder` and the `settings.sources` array when you move a note, CSV file or folder. Keep the extension and use forward slashes.

```markdown
- View: library
- Settings: {"source":"Books/Reading List.md","filter":"Unread","sort":"Title"}
```

## Watch data

Use `Space.watch` to load once, follow the sources actually used and ignore late results and errors. For example, put `<main></main>` in the view and set `settings.source` to a CSV with a `title` column and optional `cover` links.

```js
const main = document.querySelector('main')
const {ui} = Space
const shelf = Space.watch({
  load: data => data.csv.open(Space.settings.source, {required:['title']}),
  render({rows}) {
    main.replaceChildren(...rows.map(book => ui.card(
      ui.cover(() => Space.csv.link(book, 'cover'), book.title),
      book.title
    )))
  },
  error(error) { main.textContent = error.message }
})
```

- **Read through the loader argument.** Calls to `data.files.list`, `data.files.stat`, `data.files.read`, `data.csv.open`, `data.notes.list`, `data.tasks.list` and `data.query` track dependencies for this watch. Their counterparts on `Space` are one-off reads. Use `Space.settings` for paths so moves can repair them.
- **Keep loading separate from drawing.** Return the data from `load(data, signal)`. The SDK runs `render(value, signal)` for the latest successful load. Both callbacks receive an AbortSignal. Check `signal.aborted` after your own asynchronous work before changing the DOM. Keep an editor with unsaved input outside the part you replace.
- **Handle errors.** Provide `error` to show a failure. Catch failures of optional sources inside `load` so other data remains available. A missing file can appear later. A change to a file, folder or index can trigger a new load, including after Undo and Redo. Unchanged file reads are reused within this watch. Connected covers track their images separately.
- **Manage lifetime.** Call `shelf.refresh()` to force a fresh load, for example after changing a query parameter. A reconnect refreshes all watched data. Call `shelf.stop()` when replacing the watch. Closing the frame ends all subscriptions.

### Files in a folder

Use `await Space.files.list({folder:'Travel/Italy'})` for a single read. For a live list, put `<main></main>` in the view and set `settings.folder` to an ordinary workspace folder. This example opens each of the ten most recently modified files in Space.

```js
const main = document.querySelector('main')
const {ui} = Space
function report(error) { main.prepend(ui.empty(error.message)) }
Space.watch({
  load: data => data.files.list({folder:Space.settings.folder, recursive:false}),
  async render({items, errors}, signal) {
    const actions = ui.controls(report)
    const recent = items.sort((a,b) => b.mtimeMs - a.mtimeMs).slice(0,10)
    const buttons = recent.map(({name,path}, i) => ui.button(name, actions.bind({
      name:'file' + i, description:'Open ' + name, action:'open', args:{path}
    })))
    await actions.publish()
    if (signal.aborted) return
    main.replaceChildren(...errors.map(e => ui.empty(e.path + ' · ' + e.message)), ...buttons)
    if (!items.length && !errors.length) main.append(ui.empty('This folder is empty.'))
  },
  error(error) { main.replaceChildren(ui.empty(error.message)) }
})
```

`files.list({folder, recursive, limit, cursor})` defaults to the workspace root (`''`) and all subfolders. Use forward slashes without a leading or trailing slash. Set `recursive:false` for direct children. The SDK follows the continuation on each page and returns all eligible files in workspace path order, starting at the first page unless you supply a cursor. The optional `limit` sets the page size from 1 to 200. If the inventory changes between pages, start again with no cursor. For one page use [the files query](#reads).

| Result | Meaning |
| --- | --- |
| `items[].path`, `name` | Exact workspace-relative path and filename with extension. Use the path to distinguish namesakes and to open a file. |
| `extension`, `type` | Lowercase last suffix without the dot or `''`. The filename gives a type hint of `image`, `pdf`, `note`, `csv` or `other`. An image can still fail to decode. |
| `size`, `mtimeMs` | Bytes and last modification time in Unix milliseconds. Use `new Date(item.mtimeMs)` for the file date. |
| `errors[]` | Skipped descendants with `path` and `message`. A missing or inaccessible source folder rejects the request. A watch retries when the folder becomes available. |

For a photo gallery, use the [HTML](recipes/gallery/index.html), [CSS](recipes/gallery/styles.css) and [script](recipes/gallery/view.js) together in a custom view with `settings: {folder:'Travel/Italy'}`. The example filters for `type === 'image'`, mounts eight [covers](#optional-controls) per page and publishes an `open` action for each. Listing metadata loads no image bytes. To add a move button for each visible photo, set `moveTo` to an ordinary destination folder such as `Archive`. The gallery calls `stat` for the photos on the current page and publishes each move with that photo’s revision. Adding, removing, moving or changing a file refreshes the affected collection. A timestamp change alone leaves the connected cover image cached.

### Read or change a file

A file reference is `{path, rev}`. Keep the reference returned by `stat` or `read` with the data it describes. A first read requires only the path. Supplying `rev` asks Space to reject the read if the file changed. These methods work the same way on `Space.files` and in a watch on `data.files`.

| Method | Result |
| --- | --- |
| `stat({path})` | `{ref, size, mtimeMs}` without transferring file contents. |
| `read({path, rev?, as:'text'})` | `{ref, size, text}` for UTF-8 text without NUL up to 32 MiB. Text is the default. Use byte ranges for larger files. |
| `read({path, rev?, as:'bytes', offset?, length?})` | `{ref, size, offset, bytes, next?}`. The SDK decodes each page into bytes and returns a `Uint8Array`. Without `length` it reads through the end of the file, checking the same revision on each page. |

Sizes, offsets and lengths count bytes. For a large file use `length` from 1 to 262144. Continue with the returned `ref` and `offset:next` while `next` is present. A positive offset requires a revision. Restart after a conflict. For a copy, pass the reference directly to avoid loading or publishing file contents.

For example, put `<main></main>` in the view and set `settings.source` to an invoice PDF. The view reads the first four bytes on open. The button saves an exact copy at a free path when clicked.

```js
const main = document.querySelector('main')
const {files, ui} = Space
const report = error => main.replaceChildren(ui.empty(error.message))
Space.watch({
  load: data => data.files.read({path:Space.settings.source, as:'bytes', length:4}),
  async render({ref, bytes}, signal) {
    if (new TextDecoder().decode(bytes) !== '%PDF') throw Error('Expected a PDF invoice.')
    const actions = ui.controls(report)
    const copy = files.create('copy', 'Keep an invoice copy', {
      path:'Archive/Invoice.pdf', from:ref
    })
    const button = ui.button('Keep an invoice copy', actions.bind(copy))
    await actions.publish()
    if (!signal.aborted) main.replaceChildren(button)
  },
  error:report
})
```

`Space.files.create(name, description, args)`, `replace`, `move` and `delete` return [named operation declarations](#named-operations). Publish each exact declaration before displaying its control. A view can offer the same action to Codex. Changing the data in the frame never changes the published operation.

### Notes and tasks

```js
const [records, tasks] = await Promise.all([
  Space.notes.list({folder:'Health/Records', text:true}),
  Space.tasks.list({folder:'Health', status:'Open'})
])
```

Use these calls inside an async function. In a watch, substitute `data` for `Space`.

| Helper | Result |
| --- | --- |
| `notes.list({folder, recursive, text})` | `{items, errors}`. Defaults to all ordinary notes under the root, including subfolders. Set `recursive:false` for direct children. Each item has `path`. With `text:true` the SDK reads up to five notes at a time and includes `rev` and `text`. Show the `{path, message}` errors alongside usable notes. |
| `tasks.list({folder, date, status, group, note, heading, due, timezone, now})` | `{items, coverage}` across all pages. All options are optional. Defaults to the entire workspace, Any date, All tasks, Note and the browser time zone. See [task filters](#task-filters). Warn if `coverage.partial` is true. |

Use the [paged queries](#reads) directly to load a subset of a large result. Limit the controls you render to stay within the [action budget](#named-operations).

## Bridge

| Member | Contract |
| --- | --- |
| `Space.version` | Numeric API version, currently 1. |
| `Space.theme` | Local CSS tokens as strings. For example, use `Space.theme.ink` on canvas or `var(--ink)` in CSS. Other keys are `subtle`, `dim`, `line`, `hover`, `blue`, `wash`, `paper`, `focus`, `space` and `font`. |
| `Space.name`, `Space.viewName` | Current tab name and original catalog name. |
| `Space.saved`, `Space.builtIn` | Whether a file backs this tab and whether Space supplies the code. |
| `Space.opened` | Last source opened from this view, with `path` and optional `selection`, or null. Use it to restore focus on return. |
| `Space.settings` | This tab's current settings object. **Save view** uses these values. |
| `Space.selection`, `Space.filters` | Current JSON values for the active selection and filters. Both may start as `null`. Include useful references such as the note path and range. |
| `await Space.query(name, args)` | Read current data. See the table below. |
| `Space.subscribe(refresh)` | Call `refresh()` on workspace or index updates. Returns an unsubscribe function. Render once at startup as well. Discard outdated responses when reads overlap. |
| `await Space.publish({settings, selection, filters, actions})` | Replace the supplied fields of this instance's live state. Omitted fields survive. A supplied action list replaces the whole list. Publishing has no effect on files. |
| `await Space.invoke(event, name)` | Invoke one published operation. Call synchronously inside the original trusted click, keydown or drop handler. A mutation resolves with `{change}` or rejects with an error. Create and replace also return `rev` for the saved contents. Opening a note can replace this instance. Handle rejected promises in event handlers and refresh callbacks. Closing the frame cancels pending requests with `The view was closed.` |

### Reads

| Query | Arguments | Result |
| --- | --- | --- |
| `sources` | `{}` | `{notes, folders}` with arrays of ordinary workspace paths. |
| `files` | `{folder?, recursive?, limit?, cursor?}` | One page of [file metadata](#files-in-a-folder) as `{items, errors, next?}`. Pass `next` as `cursor` while present. |
| `stat` | `{path}` | `{ref, size, mtimeMs}` for an ordinary file. |
| `read` | `{path, rev?, as?, offset?, length?}` | `{ref, size, text}` by default. With `as:'bytes'`, one range as `{ref, size, offset, base64, next?}`. Use [files.read](#read-or-change-a-file) for decoded bytes. |
| `csv` | `{path}` | `{path, rev, header, rows}` for an ordinary [CSV file](#csv-files). `header` is a string array and `rows` an array of string arrays. |
| `attachment` | `{path}` | `{path, rev, mime, base64}` for a local PNG, JPEG, GIF, WebP, AVIF or BMP up to 20 MiB. Supply the exact workspace-relative image path. Only ordinary files and images in `.space/attachments/` qualify. |
| `search` | `{query, scope?, cursor?, limit?}` | A page of note hits with `path`, `rev`, `title`, `excerpt`, `from`, `to` and highlight information. The only scope is `notes`. |
| `links` | `{source?, target?, cursor?, limit?}` | One item per note link occurrence with `source`, `rev`, `target`, `from`, `to`, `excerpt`, `highlight` and `length`. |
| `tasks` | `{filters, timezone, now?, note?, heading?, due?, cursor?, limit?}` | A page of task items with `path`, `rev`, `from`, `to`, `box`, `text`, `heading`, `done`, `due`, `dateFrom` and `dateTo`. |

Search, link and task pages contain `{items, coverage, next?}`. Request up to 200 items. Pass `next` as `cursor` while it exists. Restart at zero on refresh. Show incomplete results when `coverage.partial` is true. Check `coverage.indexing` and `coverage.skipped` for the cause.

#### Note links

Use `Space.query('links', {target:'Places/Kyoto.md'})` for backlinks or pass `source` for outgoing links. Both filters together restrict the results to one directed pair. Omit both for the workspace. Paths are exact, root-relative and include the extension. Pages default to 50 occurrences, ordered by source path and position. Coverage concerns the source note when specified and all ordinary notes otherwise.

Each use of a wiki or Markdown link counts, including repeated uses of one reference definition. Images, code examples, chats, saved views and private files do not count. Compare targets with the `notes` array from `sources` to find unresolved links. Use the same array to include isolated notes. Group by path for a count of distinct neighbors.

The range `[from, to)` covers the whole link in the source Markdown at `rev`. Offsets count UTF-16 code units. The excerpt is a short line fragment with a display label. Highlight `excerpt.slice(highlight, highlight + length)`. For navigation publish an action using the original range and revision.

```js
const page = await Space.query('links', {target:'Places/Kyoto.md'})
const actions = page.items.map((link, index) => ({
  name: 'passage' + index, description: 'Open passage in ' + link.source.slice(0,480), action: 'open',
  args: {path: link.source, base: link.rev, selection: [link.from, link.to]}
}))
await Space.publish({actions})
```

#### Task filters

Task filters require all four fields. Use `folder: ''` for the entire workspace, or an ordinary folder path. Dates are `Today`, `Tomorrow`, `Any date` or `No due date`. Status is `Open`, `Completed` or `All tasks`. Group is `Note`, `Heading` or `Due date`. For an exact `due` date use `Any date` and a calendar string such as `2026-12-21`. Use `Intl.DateTimeFormat().resolvedOptions().timeZone` and omit `now` for the current time. A supplied `now` is an ISO timestamp with an offset.

### Named operations

Each action is `{name, description, action, args}`. Give each operation a unique name within the instance, up to 160 characters, and a description of 1–512 characters. Publish at most 2,000 actions. Each request and the combined live state can use up to 1,048,576 UTF-8 bytes of serialized JSON. For a large file publish a reference. Views have no private file staging area. For positional operations on tasks and CSV records, use the current `rev` as `base` and keep source offsets unchanged.

Use `open` with just `{path}` to show an attachment in Space, including a known attachment under `.space/attachments/`. Hold Ctrl or Cmd while clicking to open a separate tab. The [host viewer](../docs/product/workspace.md#read-files) handles format and size limits. The frame receives no preview bytes from navigation. Markdown and CSV targets must be ordinary files. Saved views cannot be opened this way.

| Action | Exact arguments |
| --- | --- |
| `open` | Attachments take `{path}`. CSV files take `{path, base?}`. Notes take `{path, base?, selection?: [from, to]}` with UTF-16 offsets. With `base`, Space checks the file revision, open buffer and range before navigation. Refresh on a mismatch. |
| `restoreSettings` | `{}` restores the current file’s settings or the catalog defaults. |
| `openDefault` | `{}` opens this view from the catalog with its defaults. |
| `retryIndex` | `{}` retries indexing skipped files. |
| `task` | `{path, base, box, edit}`. Choose one of `{done: true}`, `{done: false}`, `{due: '2026-12-21'}`, `{due: null}` or `{postpone: true}`. Postpone adds one day to an open, dated task. |
| `editCsv` | `{path, base, edit}` for one [CSV record operation](#csv-files). |
| `create` | `{path, from}` at an unused ordinary destination. A name collision fails. |
| `replace` | `{path, rev, from}` replaces that exact file version at the same path, even when a Markdown heading changes. A conflicting draft blocks replacement. |
| `move` | `{path, rev, to}` moves or renames a file and repairs verified links in one change. |
| `delete` | `{path, rev}` leaves references intact. The host asks for confirmation after a user interaction. Codex can delete directly when Space can undo the change. |

For `from`, supply a file reference from an ordinary file, `{text}` or `{base64}`. A referenced source remains in place. Markdown requires UTF-8 without NUL. Whole CSV files can exceed the table editor limits. Views can move and delete regular files only. On a conflict, inspect the current file before offering a new operation.

Publish exact arguments before enabling an action. A user interaction can invoke one operation. Synthetic events, timers, subscriptions and old instances cannot authorize edits. Codex uses a separate host invocation for one published name and its exact arguments. No view can start an assignment or confirm a manual deletion.

### CSV files

Keep the path in `settings.source`, for example `Data/Expenses.csv`. Use a UTF-8 file outside `.space/` up to 1 MiB, 1,000 columns and 100,000 fields including the header. The first record supplies the header. It also determines the separator by counting unquoted commas and semicolons, with commas winning ties. A blank file has no columns or rows. Inconsistent widths or invalid quoting reject the query. Offer to open the source for repair.

**Read fields by name.** Use `await Space.csv.open(path)` or `await data.csv.open(path)` inside a watch. The result has `path`, `rev`, `header` and `rows`. Each row is a read-only object keyed by exact header names, including spaces. Values are strings. An empty cell gives `''`. An absent or repeated column gives `undefined`. Pass `{required:['title','author']}` as the second argument to reject missing or repeated required names immediately. Additional columns and column order do not affect that check.

Filter and sort the rows freely. Keep the original row objects for the following helpers. Copying an object loses its source identity.

| Helper | Use |
| --- | --- |
| `Space.csv.source(row)` | Get `{path, rev, row}` with the original zero-based data row. Useful for publishing a selection. |
| `Space.csv.link(row, 'cover')` | Resolve a file link from the CSV folder. Returns `undefined` for a missing column or empty cell. Throws for an ambiguous column or invalid path. Check availability separately. |
| `Space.csv.update(row, {Amount:'130', Description:'Train'})` | Prepare the exact arguments for an `editCsv` action. Returns `undefined` for no changes. Unknown or repeated target names fail. No file is written. |

Use literal links starting with `./` or `../`. In `Travel/Trips.csv`, `./Covers/Day #1.webp` tracks `Travel/Covers/Day #1.webp`. Spaces, percent signs and `#` are literal. A plain path without the prefix stays text. No column declaration is needed.

**Save a form.** See the working expense editor's [HTML](recipes/expenses/index.html) and [script](recipes/expenses/view.js). Use them with empty CSS and a table containing `Description`, `Category` and `Amount` columns. The example sorts travel expenses and edits two fields together.

```js
const controls = Space.ui.controls(showError)
const draft = controls.csvSave('save', row, {
  button: saveButton, input: form, description:'Update expense',
  values: () => ({Description: description.value, Amount: amount.value}),
  saved: () => form.close()
})
```

Use a dedicated button and a unique action name. The SDK prepares the proposal immediately and on each bubbling input event. Return only edited fields or their exact original strings. HTML fields can normalize line breaks, as shown in the example. Return `undefined` from `values` while the form is invalid. Call `draft.prepare()` after programmatic changes and `draft.close()` on cancel or disposal, including after a conflict. Keep the same controls registry while editing so its other actions survive.

Save is enabled only for the latest published change. A click commits all changed fields together. If someone changes the file, show the error and keep the input available for review. If the user types again while saving, the SDK reports that the earlier values were saved and skips the `saved` callback. Reopen with a reviewed record in either case. Never retry a stale edit automatically.

When Space moves a configured source while a form is open, it disconnects the old view and offers **Reload view**. Copy the draft before reloading. The new view uses the repaired settings. This protection lasts only while the view is open.

**Positional operations.** The lower-level `Space.query('csv', {path})` returns arrays of strings. Keep the revision and original zero-based positions from that same read. Publish one `editCsv` operation with `{path, base:rev, edit}`. Use the file editor to change headers, or publish a separate whole-file replacement after reading the complete file.

| `edit` | Effect |
| --- | --- |
| `{kind:'set', row, column, value}` | Replace one cell with the string `value`. |
| `{kind:'updateRow', row, changes:[{column, value}]}` | Change one or more distinct columns of a single record. An invalid change rejects the entire edit. One Undo restores all fields together. |
| `{kind:'insertRow', row, values}` | Insert before `row`, or append at `rows.length`. Supply one string per column. |
| `{kind:'deleteRow', row}` | Remove the data record immediately. Make the effect clear in the control. |

### Plain JavaScript

This example opens a reading list using only the bridge. Set `settings` to `{"source":"Books/Reading List.md"}`. In `source`, use `api: 1`, `<main></main>` for `html`, an empty string for `css` and the following script for `js`.

```js
const main = document.querySelector('main')
const path = Space.settings.source
const open = document.createElement('button')
open.textContent = 'Open ' + path
open.disabled = true
main.append(open)
const report = error => main.append(document.createTextNode(error.message))
Space.publish({
  selection: {path},
  actions: [{name:'source', description:'Open reading list', action:'open', args:{path}}]
}).then(() => { open.disabled = false }).catch(report)
open.onclick = event => Space.invoke(event, 'source').catch(report)
```

## Optional controls

`Space.ui` returns DOM nodes through these [local helpers](ui.ts).

| Helper | Use |
| --- | --- |
| `button(label, click)`, `checkbox(label, checked, click)` | Native controls with a click listener that receives the original event. |
| `icon(name)`, `iconButton(name, label, click)` | For a visible label, prepend an `icon` to a regular `button`. Use `iconButton` for a compact icon with the label as its accessible name and tooltip. Icons include `book`, `calendar`, `check`, `chevron`, `close`, `filter`, `folder`, `layers`, `note`, `postpone` and `restore`. |
| `menu(label, options, value, change)`, `filter(label, options, value, change)` | A native select or a select with a visible label. Options are strings or `{value, label}`. The callback receives the new string value. |
| `tabs(label, options, value, change)`, `segments(label, options, value, change)` | Choose one string value using the same options as `menu`. Tabs support Left, Right, Home and End. The view switches the visible content. |
| `search(label, value, change)` | A labelled search input. The callback receives the current text on input. The view decides what matches. |
| `filterBar(fields, change, resetLabel?)` | Pass a record such as `{year:{label:'Year',options:['All','2026'],value:'2026'}}`. The callback receives all selected values as a record. Reset chooses each field's `initial` or its first option. |
| `cover(pathOrResolver, alt, fallback = alt)` | Returns a node immediately. Pass a path or a function that resolves it as in [Watch data](#watch-data). An empty source shows the fallback. Invalid links and unavailable images add a message. Connected covers share reads and follow changes. |
| `heading(text)`, `list(items)`, `card(...children)`, `empty(text)` | Section heading, list of nodes or strings, article, or empty status. |
| `await imagePreview(path, alt)` | An image element for a workspace image. No referring note is required. |
| `day(offset = 0)` | Browser-local calendar date as `YYYY-MM-DD`. |

The [theme](theme.css) gives `menu`, `filter` and plain HTML dropdowns the same inset arrow as Space. Use `background-color` to change the fill and leave `padding-inline-end` to the theme. Overriding `background` can remove the arrow image. The browser draws its own arrow in forced colors.

Create `const actions = Space.ui.controls(showError)` for each render. Use `actions.taskRow(id, item, options?)` with a task query item and a short unique ID. Reuse an ID only for the same operation, such as a task repeated in two groups. The row options include `context` for the source label, `compact` for the date control and `shortcuts` for Today and Tomorrow. Use `actions.noteLink(name, path, label, selection?, base?)` to navigate to a note. For custom controls, `actions.bind(declaration)` returns a listener for the named operation. Finish with `await actions.publish({settings, filters, selection})` before showing the controls. This includes all registered actions and routes invocation errors to `showError`. A new action list invalidates controls from an older render. Publishing only filters or selection keeps the existing actions.

## Check a view

- Open offline, refresh and reopen. Check that opening and notifications leave source files and history unchanged.
- Try empty and missing sources, multiple pages, partial indexing and a concurrent edit. Ignore late results from older reads.
- Check keyboard navigation, focus and narrow windows. Match published selections, filters and operations to the controls with `inspect`.
- In a disposable workspace, try a change once and undo it. Verify every occurrence, one history entry, stale revisions and confirmation for a manual deletion.
- Save two variants. Before changing shared code, check affected variants with `loadSource`. Verify independent settings, fallback values and undo.
