# Space view API 1

In **Search Space**, select **Views** to run **Task overview**, **Bookshelf** or **Knowledge Graph**. All three work offline with the Space service running. Opening an example leaves the workspace unchanged. **Save view** writes the shared implementation and the first settings file together. Save again under a new name to keep a different set of filters.

| Example | Try it with your own notes |
| --- | --- |
| [Task overview](examples/overview/view.js) | Put `- [ ] Choose a faucet 📅 2026-12-21` in `Projects/Apartment.md` or change **Source**. Each page groups up to 100 open tasks by due period and then by note. The week ends on Sunday in the browser's local calendar. Complete either occurrence and undo once. |
| [Bookshelf](examples/bookshelf/view.js) | In `Books/Reading List.md`, put `- [ ] The Left Hand of Darkness — Ursula K. Le Guin` on a line. Each checkbox represents a book. Checked means read. Choose another note in **Source**, select a cover, filter to **Unread** or use **Open source**. The shelf sorts all matching books before paging. |
| [Knowledge Graph](examples/graph/view.js) | In `Trip.md` write `Visit [[Places/Kyoto]]` and create `Places/Kyoto.md`. Choose Kyoto on the map, open **Links** and follow the passage back to the trip. |

Change `const sortOptions = ['Title']` in a saved bookshelf's shared `view.js` to `const sortOptions = ['Title', 'Author']`. Both variants gain the option. Select it in one tab. Reverting the code returns an unavailable order to **Title** and preserves each tab's filter.

When a subscription refreshes a list, restore keyboard focus only if the same control and source item still exist. Identify a row by source path, revision and checkbox offset. Include the group if the row appears twice. A list position alone can refer to a different action after sorting.

## Write a view

In **Views**, choose **New view** and enter a name, folder, implementation ID, JSON settings and code. Use 1–80 letters, digits, underscores or hyphens starting with a letter or digit for the ID. Avoid `tasks`, `history` and the bundled IDs `bookshelf`, `overview` and `graph`. Creating a view writes its first settings file and four shared files under `.space/views/<id>/`.

- `api.md` declares the version with a line `- API: 1` and stores the original name and settings for **Views**.
- `index.html` contains the body fragment.
- `styles.css` extends the [theme](theme.css).
- `view.js` runs as a classic browser script after the fragment is in place. No imports, build server or network access are needed.

Each tab has its own `window.Space`. Scripts run in an isolated frame. Use the bridge below for reads and actions. Use DOM text nodes for workspace text. Keep credentials, confirmations and application controls outside the frame.

Opening a view from **Views** uses its original settings. **Save view** creates a variant using the settings published by the current tab. Both files use Markdown. For example, an implementation in `.space/views/library/` can use this `api.md`.

```markdown
# Library

- View: library
- Source: Books/Reading List.md
- Settings: {"filter":"All","sort":"Title"}
- API: 1
```

A variant uses its own name and settings and points to the same implementation. Paths use forward slashes relative to the workspace root, including the extension. Keep note and folder references in `settings.source`, `settings.folder` or `settings.sources` (an array of paths) so Space can repair them on a move.

```markdown
# Want to Read

- View: library
- Source: Books/Reading List.md
- Settings: {"filter":"Unread","sort":"Title"}
```

## Bridge

| Member | Contract |
| --- | --- |
| `Space.version` | Numeric API version, currently 1. |
| `Space.theme` | Local CSS tokens as strings. For example, use `Space.theme.ink` on canvas or `var(--ink)` in CSS. Other keys are `subtle`, `dim`, `line`, `hover`, `blue`, `wash`, `paper`, `focus`, `space` and `font`. |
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
| `attachment` | `{note, path}` | `{path, rev, mime, base64}` for a local image referenced by the named note. |
| `search` | `{query, scope?, cursor?, limit?}` | A page of note hits with `path`, `rev`, `title`, `excerpt`, `from`, `to` and highlight information. The only scope is `notes`. |
| `links` | `{source?, target?, cursor?, limit?}` | One item per note link occurrence with `source`, `rev`, `target`, `from`, `to`, `excerpt`, `highlight` and `length`. |
| `tasks` | `{filters, timezone, now?, note?, heading?, due?, cursor?, limit?}` | A page of task items with `path`, `rev`, `from`, `to`, `box`, `text`, `heading`, `done`, `due`, `dateFrom` and `dateTo`. |

Pages contain `{items, coverage, next?}`. Request up to 200 items. Pass `next` as `cursor` while it exists. Restart at zero on refresh. Show incomplete results when `coverage.partial` is true. Check `coverage.indexing` and `coverage.skipped` for the cause.

#### Note links

Use `Space.query('links', {target:'Places/Kyoto.md'})` for backlinks or pass `source` for outgoing links. Both filters together restrict the results to one directed pair. Omit both for the workspace. Paths are exact, root-relative and include the extension. Pages default to 50 occurrences, ordered by source path and position. Coverage concerns the source note when specified and all ordinary notes otherwise.

Each use of a [wiki or Markdown link](../docs/product/notes.md#internal-note-links) counts, including repeated uses of one reference definition. Images, code examples, chats, saved views and private files do not count. Compare targets with the `notes` array from `sources` to find unresolved links. Use the same array to include isolated notes. Group by path for a count of distinct neighbors.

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

Each action is `{name, description, action, args}`. Give each operation a unique name within the instance, up to 160 characters, and a description of 1–512 characters. Publish at most 2,000 actions. Each request and the combined live state can use up to 1,048,576 UTF-8 bytes of serialized JSON. Use ordinary Markdown notes for all targets. Use the current `rev` as `base` and keep source offsets unchanged.

| Action | Exact arguments |
| --- | --- |
| `open` | `{path, base?, selection?: [from, to]}` with UTF-16 offsets into the note. With `base`, Space checks the file revision, open buffer and range before navigation. Refresh on a mismatch. |
| `task` | `{path, base, box, edit}`. Choose one of `{done: true}`, `{done: false}`, `{due: '2026-12-21'}`, `{due: null}` or `{postpone: true}`. Postpone adds one day to an open, dated task. |
| `save` | `{path, base, text}`. Use `base: 'absent'` to create a note. |
| `move` | `{path, base, to}`. |
| `delete` | `{path, base}`. Space requests confirmation from the user. |

Publish exact arguments before enabling an action. A user interaction can invoke one operation. Synthetic events, timers, subscriptions and old instances cannot authorize edits. Codex uses a separate host invocation for one published name and its exact arguments. No view can start an assignment or approve a deletion.

### Plain JavaScript

This example uses only the bridge. In **New view**, supply `{"source":"Books/Reading List.md"}` as settings, `<main></main>` as HTML and this code as JS. It opens the selected source without using any UI components.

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
| `icon(name)`, `iconButton(name, label, click)` | Inline SVG. The button uses the label for both its accessible name and tooltip. Icons include `book`, `calendar`, `check`, `close`, `filter`, `note` and `postpone`. |
| `menu(label, options, value, change)`, `filter(label, options, value, change)` | A native select or a select with a visible label. Options are strings or `{value, label}`. The callback receives the new string value. |
| `heading(text)`, `list(items)`, `card(...children)`, `empty(text)` | Section heading, list of nodes or strings, article, or empty status. |
| `await imagePreview(note, path, alt)` | An image element for a referenced attachment. |
| `day(offset = 0)` | Browser-local calendar date as `YYYY-MM-DD`. |

Create `const actions = Space.ui.controls(showError)` for each render. Use `actions.taskRow(id, item)` with a task query item and a short unique ID. Reuse an ID only for the same operation, such as a task repeated in two groups. Use `actions.noteLink(name, path, label, selection?)` to navigate to a note. For custom controls, `actions.bind(declaration)` returns a listener for the named operation. Finish with `await actions.publish({settings, filters, selection})` before showing the controls. This includes all registered actions and routes invocation errors to `showError`. A new action list invalidates controls from an older render. Publishing only filters or selection keeps the existing actions.

See the [authoring skill](skills/space-view-author/SKILL.md) and [review skill](skills/space-view-review/SKILL.md) for the corresponding Codex workflow.
