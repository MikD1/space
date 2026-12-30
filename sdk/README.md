# Space view API 1

In **Search Space**, open **Views**. Space ships two implementations. Both use the same isolated frame, API and file format as views you create. They work offline with the local service running.

| View | Try it with your own notes |
| --- | --- |
| [Tasks](examples/tasks/view.js) | Put `- [ ] Choose a faucet` in `Projects/Apartment.md`. Choose **Any date**, set **Source** to Projects and save **Renovation**. Change a due date and undo it. |
| [Knowledge Graph](examples/graph/view.js) | Write `Visit [[Places/Kyoto]]` in `Trip.md` and create `Places/Kyoto.md`. Choose Kyoto, open **Links** and follow a passage back to the trip. |

Opening a view leaves your files unchanged. **Save view** creates a settings file. Updates to Space apply to every saved variant of a built-in view. For an independent implementation, read either example and create a new view with your own ID.

When a subscription refreshes a list, restore keyboard focus only if the same control and source item still exist. Identify a row by source path, revision and checkbox offset. Include the group if the row appears twice. A list position alone can refer to a different action after sorting.

## Write a view

For a new implementation, use `saveCustom` with a `.view.md` path, a fresh `implementation` ID, `settings`, `source` and an optional `icon`. The filename supplies the view name. For the ID, use 1–80 letters, digits, underscores or hyphens starting with a letter or digit. Space reserves `tasks`, `graph` and `history`.

Space saves the first variant together with four files under `.space/views/<id>/`.

- `view.md` holds the catalog name, API version, icon and defaults. The directory name gives the stable ID.
- `index.html` contains the body fragment.
- `styles.css` extends the [theme](theme.css).
- `view.js` runs as a classic browser script after the fragment is in place.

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
| `await Space.invoke(event, name)` | Invoke one published operation. Call synchronously inside the original trusted click, keydown or drop handler. A mutation resolves with its committed change or rejects with an error. Opening a note can replace this instance. Handle rejected promises in event handlers and refresh callbacks. Closing the frame cancels pending requests with `The view was closed.` |

### Reads

| Query | Arguments | Result |
| --- | --- | --- |
| `sources` | `{}` | `{notes, folders}` with arrays of ordinary workspace paths. |
| `read` | `{path}` | `{path, rev, text}` for an ordinary Markdown note. |
| `csv` | `{path}` | `{path, rev, header, rows}` for an ordinary [CSV file](#csv-files). `header` is a string array and `rows` an array of string arrays. |
| `attachment` | `{path}` | `{path, rev, mime, base64}` for a local PNG, JPEG, GIF, WebP, AVIF or BMP up to 20 MiB. Supply the exact workspace-relative image path. Only ordinary files and images in `.space/attachments/` qualify. |
| `search` | `{query, scope?, cursor?, limit?}` | A page of note hits with `path`, `rev`, `title`, `excerpt`, `from`, `to` and highlight information. The only scope is `notes`. |
| `links` | `{source?, target?, cursor?, limit?}` | One item per note link occurrence with `source`, `rev`, `target`, `from`, `to`, `excerpt`, `highlight` and `length`. |
| `tasks` | `{filters, timezone, now?, note?, heading?, due?, cursor?, limit?}` | A page of task items with `path`, `rev`, `from`, `to`, `box`, `text`, `heading`, `done`, `due`, `dateFrom` and `dateTo`. |

Pages contain `{items, coverage, next?}`. Request up to 200 items. Pass `next` as `cursor` while it exists. Restart at zero on refresh. Show incomplete results when `coverage.partial` is true. Check `coverage.indexing` and `coverage.skipped` for the cause.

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

Each action is `{name, description, action, args}`. Give each operation a unique name within the instance, up to 160 characters, and a description of 1–512 characters. Publish at most 2,000 actions. Each request and the combined live state can use up to 1,048,576 UTF-8 bytes of serialized JSON. Use ordinary Markdown notes for file targets except where CSV is explicitly supported. Use the current `rev` as `base` and keep source offsets unchanged.

| Action | Exact arguments |
| --- | --- |
| `open` | `{path, base?, selection?: [from, to]}` with UTF-16 offsets into the note. For CSV files use `{path, base?}` without a selection. With `base`, Space checks the file revision, open buffer and range before navigation. Refresh on a mismatch. |
| `restoreSettings` | `{}` restores the current file’s settings or the catalog defaults. |
| `openDefault` | `{}` opens this view from the catalog with its defaults. |
| `retryIndex` | `{}` retries indexing skipped files. |
| `task` | `{path, base, box, edit}`. Choose one of `{done: true}`, `{done: false}`, `{due: '2026-12-21'}`, `{due: null}` or `{postpone: true}`. Postpone adds one day to an open, dated task. |
| `editCsv` | `{path, base, edit}` for one [CSV record operation](#csv-files). |
| `save` | `{path, base, text}`. Use `base: 'absent'` to create a note. |
| `move` | `{path, base, to}`. |
| `delete` | `{path, base}`. Space asks for confirmation on a user interaction. A Codex invocation deletes immediately and records the change for undo. |

Publish exact arguments before enabling an action. A user interaction can invoke one operation. Synthetic events, timers, subscriptions and old instances cannot authorize edits. Codex uses a separate host invocation for one published name and its exact arguments. No view can start an assignment or confirm a manual deletion.

### CSV files

Keep the path in `settings.source`, for example `Data/Expenses.csv`. Use a UTF-8 file outside `.space/` up to 1 MiB, 1,000 columns and 100,000 fields including the header. The first record supplies the header. It also determines the separator by counting unquoted commas and semicolons, with commas winning ties. A blank file has no columns or rows. Inconsistent widths or invalid quoting reject the query. Offer to open the source for repair.

Treat every value as text. Use zero-based source positions. Row 0 is the first record after the header. Carry the original row index through sorting, filtering and pagination. Keep the revision from the same query. Never retry a stale operation against a newer revision without checking the record again.

| `edit` | Effect |
| --- | --- |
| `{kind:'set', row, column, value}` | Replace one cell with the string `value`. |
| `{kind:'insertRow', row, values}` | Insert before `row`, or append at `rows.length`. Supply one string per column. |
| `{kind:'deleteRow', row}` | Remove the data record immediately. Make the effect clear in the control. |

For a link, write one literal path relative to the table, including `./` or `../` at the start. In `Travel/Trips.csv`, `./Covers/Day 1.webp` tracks `Travel/Covers/Day 1.webp`. Resolve the path from the CSV folder before calling `await Space.ui.imagePreview('Travel/Covers/Day 1.webp', 'Day 1')`. Spaces and `#` are literal. A plain path without the prefix stays text. No column declaration is needed.

Use the file editor for column changes. A view cannot save, move or delete the entire CSV. For a table with columns `Description,Category,Amount`, this example publishes one correction for the most expensive travel item. Use `<main></main>` as the body.

```js
const main = document.querySelector('main')
let generation = 0
async function refresh() {
  const turn = ++generation
  main.replaceChildren()
  try {
    const {path, rev:base, header, rows} = await Space.query('csv', {path:Space.settings.source})
    if (turn !== generation) return
    const item = rows.map((values,row) => ({values,row}))
      .filter(x => x.values[1] === 'Travel')
      .sort((a,b) => Number(b.values[2]) - Number(a.values[2]))[0]
    if (header.length !== 3 || header.join() !== 'Description,Category,Amount' || !item || item.values[2] === '130') {
      await Space.publish({actions:[]})
      if (turn === generation) main.textContent = 'No correction available.'
      return
    }
    const edit = {kind:'set', row:item.row, column:2, value:'130'}
    const description = 'Set the amount in row ' + (item.row+1) + ' to 130'
    await Space.publish({actions:[{name:'correct', description, action:'editCsv', args:{path,base,edit}}]})
    if (turn !== generation) return
    main.append(item.values[0] + ' ' + item.values[2] + ' ',
      Space.ui.button(description, event => Space.invoke(event,'correct').catch(error => {
        if (turn === generation) main.textContent = error.message
      })))
  } catch (error) {
    if (turn === generation) main.textContent = error.message
  }
}
Space.subscribe(refresh)
refresh()
```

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
