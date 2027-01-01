# Space view API 1

## Write a view

Use `saveView` for variants or `saveCustom` with `{path,implementation,settings,source,icon?}` for new code. Name the variant `*.view.md`. Use a fresh ID matching `^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$` except `tasks`, `graph`, `history`. Supply `source:{api:1,html,css,js}` (body fragment, styles, classic script run after loading HTML).

`.space/views/<id>/` holds `index.html`, `styles.css`, `view.js` and defaults in `view.md`.

```markdown
# Library

- API: 1
- Icon: book-open
- Settings: {"folder":"Books"}
```

Variants store `- View: library` and `- Settings: {"folder":"Reviews"}` on separate lines. For move repairs put root-relative paths (forward slashes, extensions) in `settings.source`, `settings.folder` or array `settings.sources`.

Icons include panels-top-left (default), square-check-big, network, book-open, calendar, layout-grid, map, chart-column and star. See [Tasks](examples/tasks/view.js) and [Graph](examples/graph/view.js).

Each offline tab uses `window.Space` without direct network or filesystem access. Open, restore and refresh permit reads of ordinary files. Exclude root `Incoming/`, `.space/` (except dedicated attachment calls), Git, saved views and symlinks. Render text with text nodes. Only [named operations](#named-operations) can write. Leave credentials and confirmations to the host.

## Watch data

Live links for `html:"<main></main>"`, `css:""`, `settings:{folder:"Books"}`.

```js
const main = document.querySelector('main')
const {ui} = Space
const report = error => main.replaceChildren(ui.empty(error.message))
const watch = Space.watch({
  load: data => data.notes.list({folder:Space.settings.folder}),
  async render({items}, signal) {
    const controls = ui.controls(report)
    const links = items.slice(0,10).map(({path}, i) =>
      controls.noteLink('note' + i, path, path))
    await controls.publish()
    if (!signal.aborted) main.replaceChildren(
      links.length ? ui.list(links) : ui.empty('No notes.'))
  },
  error:report
})
```

`load(data,signal)` tracks reads through `data` and reuses unchanged results. Calls on `Space` are one-off. Watches load immediately, follow files, folders and the index, and refresh on reconnect. Catch optional failures in `load`. Only current results reach `render(value,signal)` or `error`. Check `signal.aborted` after awaits. Keep drafts outside replaced DOM.

Call `watch.refresh()` on parameter changes and `watch.stop()` before replacing a watch.

### Files in a folder

`await data.files.list({folder?,recursive?,limit?,cursor?})` returns `{items,errors}` in path order across all pages. Defaults to root `''`, recursive. `limit` sets page size (1–200). Restart after inventory changes.

Items have `path`, `name`, lowercase `extension` without dot, `type` (image, pdf, note, csv, other), byte `size` and Unix `mtimeMs`. Show `{path,message}` errors. Unavailable folders reject.

Gallery [HTML](recipes/gallery/index.html), [CSS](recipes/gallery/styles.css) and [JS](recipes/gallery/view.js) use `settings.folder` and optional `settings.moveTo`.

### Read or change a file

Await `data.files` or `Space.files` methods. Keep `ref` (`{path,rev}`) with the data. A supplied `rev` must match.

| Call | Result |
| --- | --- |
| `stat({path})` | `{ref,size,mtimeMs}` |
| `read({path,rev?,as:'text'})` | `{ref,size,text}` (default, UTF-8 without NUL, up to 32 MiB) |
| `read({path,rev?,as:'bytes',offset?,length?})` | `{ref,size,offset,bytes,next?}` with a Uint8Array, through EOF by default |

Continue with `{...ref,as:'bytes',offset:next,length}` (1–262144 bytes) while `next` exists. Positive offsets need `rev`. Restart on conflict.

`Space.files.create(name,description,args)`, `replace`, `move` and `delete` return declarations for [controls](#optional-controls).

### Notes and tasks

- `await data.notes.list({folder?,recursive?,text?})` returns `{items,errors}` for all notes by default. Items have `path`. `text:true` adds `rev,text` or `{path,message}` errors.
- `await data.tasks.list({folder,date,status,group,note,heading,due,timezone,now})` takes any subset and returns `{items,coverage}` across all pages. See [filters](#task-filters).

## Bridge

- `Space.version` is 1. `name` and `viewName` label tab and catalog. Flags `saved` and `builtIn` mean file-backed and installed. `opened` holds the last `{path,selection?}` or null.
- `Space.settings` drives **Save view**. `Space.selection` and `Space.filters` accept JSON including null.
- `await Space.publish({settings,selection,filters,actions})` replaces supplied fields in memory. New actions invalidate old controls.
- `Space.subscribe(refresh)` listens for updates and returns an unsubscribe function. Render on startup and ignore late results.
- Call `Space.invoke(event,name)` synchronously on trusted click, keydown or drop. One input permits one published operation. Codex invokes an exact binding separately. Edits return `{change}` plus `rev` for create and replace. Catch errors including frame closure. Views cannot confirm deletions or start assignments.

### Reads

Use `await Space.query(name,args)` or `await data.query(name,args)` in a watch.

| Query and arguments | Result |
| --- | --- |
| `sources {}` | `{notes,folders}` path arrays |
| `files {folder?,recursive?,limit?,cursor?}` | One metadata page `{items,errors,next?}` |
| `stat`, `read` | [Same arguments and results](#read-or-change-a-file) except byte reads return one `base64` range |
| `csv {path}` | `{path,rev,header,rows}` with string arrays for header and records |
| `attachment {path}` | `{path,rev,mime,base64}` for PNG, JPEG, GIF, WebP, AVIF or BMP up to 20 MiB in ordinary folders or `.space/attachments/` |
| `search {query,scope?}` | Only `notes`. `path,rev,title,excerpt,from,to,highlight,length` |
| `links {source?,target?}` | Occurrences with `source,rev,target,from,to,excerpt,highlight,length` |
| `tasks {filters,timezone,now?,note?,heading?,due?}` | Items have `path,rev,from,to,box,text,heading,done,due,dateFrom,dateTo` |

Search, links and tasks take `limit` (1–200) and `cursor`, returning `{items,coverage,next?}`. Follow `next` as `cursor`. Restart on refresh. Warn on `coverage.partial` and check `coverage.indexing` and `coverage.skipped`.

#### Note links

Use exact `target` for backlinks, `source` for outgoing or both for a pair. Count wiki and Markdown uses including repeated references. Skip images and code. Compare paths with `notes` from `sources` for missing or isolated notes.

Highlight `excerpt.slice(highlight,highlight+length)`. Open the full UTF-16 range `[from,to)` with `{path:source,base:rev,selection:[from,to]}`.

#### Task filters

Raw queries require `timezone` and all `filters` fields. `tasks.list` defaults to browser zone and first options.

- `folder` — `''` or a folder path
- `date` — Any date, Today, Tomorrow, No due date
- `status` — All tasks, Open, Completed
- `group` — Note, Heading, Due date

`due` (YYYY-MM-DD) requires Any date. `now` defaults to current time or takes an ISO timestamp with offset.

### Named operations

Publish `{name,description,action,args}` before enabling controls. Use ≤2,000 actions with unique names (1–160 characters) and descriptions (1–512). Each request and total state ≤1 MiB UTF-8 JSON. Keep original positions with `base:rev`. Review conflicts before retry.

| Action | Exact arguments |
| --- | --- |
| `open` | Notes `{path,base?,selection?:[from,to]}`, CSV `{path,base?}`, local or shared attachments `{path}`. `base` checks revision, buffer and range. Ctrl/Cmd-click opens a tab. |
| `restoreSettings`, `openDefault`, `retryIndex` | `{}` restores settings, opens catalog defaults or retries skipped sources |
| `task` | `{path,base,box,edit}` with `{done:true}`, `{done:false}`, `{due:'2026-12-21'}`, `{due:null}` or `{postpone:true}` (+1 day for open dated tasks) |
| `editCsv` | `{path,base,edit}` for [one record](#csv-files) |
| `create` | `{path,from}` at a free path |
| `replace` | `{path,rev,from}` preserves path. Draft conflicts block replacement. |
| `move` | `{path,rev,to}` repairs verified links |
| `delete` | `{path,rev}` leaves links. Host confirms manual deletion. Codex deletes directly with undo. |

Edit ordinary files only. Pass a reference (copy), `{text}` or `{base64}` as `from`. Markdown requires UTF-8 without NUL. Whole CSV files may exceed table limits.

### CSV files

Table limits include headers. Use UTF-8, ≤1 MiB, ≤1,000 columns, ≤100,000 fields. The separator is comma unless unquoted semicolons outnumber commas in the header. Blank files return no rows or columns. Fix invalid quoting or widths in source.

`await data.csv.open(path,{required:['Amount']})` returns `{path,rev,header,rows}`. Optional `required` names must occur once. Frozen rows map exact headers to strings. Missing or repeated names yield `undefined`. Keep original objects when sorting.

- `Space.csv.source(row)` returns `{path,rev,row}`.
- `Space.csv.link(row,'cover')` resolves literal `./` or `../` paths from the CSV folder. Missing or empty gives `undefined`. Ambiguity or invalid paths throw. Check existence separately.
- `Space.csv.update(row,{Amount:'130'})` returns `editCsv` arguments or `undefined` if unchanged. Unknown or repeated targets throw.

Use original zero-based data rows and columns. Pick one `edit` per save and undo.

- `{kind:'set',row,column,value}` sets a string.
- `{kind:'updateRow',row,changes:[{column,value}]}` updates distinct columns atomically.
- `{kind:'insertRow',row,values}` inserts one string per column before `row`, appending at `rows.length`.
- `{kind:'deleteRow',row}` deletes immediately.

Expense editor [HTML](recipes/expenses/index.html) and [JS](recipes/expenses/view.js) use Description, Category and Amount columns.

```js
const draft = controls.csvSave('save', row, {
  button:saveButton, input:form, description:'Update expense',
  values:() => ({Amount:amount.value}), saved:() => form.close()
})
```

Use one controls registry and a dedicated button. Return edited fields or exact originals, `undefined` while invalid. Input prepares changes. Call `draft.prepare()` after scripted changes and `draft.close()` on disposal. Conflicts or typing during save can skip `saved`. Keep drafts for review. Never auto-retry. Copy before reloading a moved source.

### Plain JavaScript

Use `<button disabled>Open</button>` with a note in `settings.source`.

```js
const button = document.querySelector('button')
const path = Space.settings.source
const report = error => document.body.append(error.message)
button.onclick = event => Space.invoke(event,'read').catch(report)
Space.publish({selection:{path}, actions:[
  {name:'read',description:'Open note',action:'open',args:{path}}
]}).then(() => { button.disabled = false }).catch(report)
```

## Optional controls

Create `const controls = Space.ui.controls(report)` per render. Use short unique IDs. Before display call `await controls.publish({settings,filters,selection})` with any subset.

- `controls.bind(declaration)` returns a click listener.
- `controls.noteLink(name,path,label,selection?,base?)` opens a note.
- `controls.taskRow(id,item,{context,compact,shortcuts})` accepts optional source label, compact date and Today/Tomorrow shortcuts.

[Space.ui](ui.ts) also provides these helpers.

- `button(label,click)`, `checkbox(label,checked,click)`, `iconButton(name,label,click)`, `icon(name)`. Icons include book, calendar, check, chevron, close, filter, folder, layers, note, postpone and restore.
- `menu(label,options,value,change)`, `filter`, `tabs`, `segments` take strings or `{value,label}` options and report a string. `search(label,value,change)` reports input.
- `filterBar(fields,change,resetLabel?)` maps keys to `{label,options,value?,initial?}`, reports all values and resets to initial or first option.
- `heading(text)`, `list(items)`, `card(...children)`, `empty(text)`.
- `cover(pathOrResolver,alt,fallback=alt)` follows connected images. `await imagePreview(path,alt)` loads once.
- `day(offset=0)` returns local YYYY-MM-DD.

Use [theme](theme.css) strings via `Space.theme.ink` or `var(--ink)`. Other keys include subtle, dim, line, hover, blue, wash, paper, focus, space and font. Preserve select arrows with `background-color` and theme end padding.

## Check a view

- Open offline, refresh and reopen without writes. Test empty and missing sources, paging, partial coverage, conflicts and late results.
- Check keyboard and narrow windows. Restore focus by control, path, revision, checkbox offset and group. Compare `inspect` with selection, filters and actions.
- In disposable data check one edit and undo, stale revisions and manual delete confirmation. Verify two variants and defaults. Check `loadSource` before changing shared code.
