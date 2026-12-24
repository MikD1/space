// Each checkbox in the source note is one book, e.g. "- [ ] The Dispossessed — Ursula K. Le Guin".
const {ui} = Space
const shelf = document.querySelector('#shelf')
const alert = document.querySelector('[role=alert]')
const sortOptions = ['Title']
const settings = {
  source: Space.settings.source || 'Books/Reading List.md',
  filter: Space.settings.filter === 'Unread' ? 'Unread' : 'All',
  sort: sortOptions.includes(Space.settings.sort) ? Space.settings.sort : 'Title'
}
let selection = Space.selection
let page = Space.filters?.page ?? 0

function showError(error) {
  alert.textContent = error.message || String(error)
}

function book(item) {
  const [title, author = ''] = item.text.split(/\s+[—–-]\s+/, 2)
  return {...item, title: title || 'Untitled', author}
}

function card(item, index, actions) {
  const {title, author, path, rev, box, from, to, done} = item
  const id = 'book' + index
  const cover = document.createElement('button')
  cover.className = 'cover ' + ['indigo', 'terra', 'pine', 'plum'][title.codePointAt(0) % 4]
  cover.setAttribute('aria-label', 'Select ' + title)
  cover.setAttribute('aria-pressed', String(selection?.path === path && selection.box === box))
  const name = document.createElement('span')
  name.textContent = title
  const by = document.createElement('small')
  by.textContent = author
  cover.append(ui.icon('book'), name, by)
  cover.onclick = () => {
    const next = selection?.box === box ? null : {path, title, author, box, from, to}
    selection = next
    for (const other of shelf.querySelectorAll('.cover')) other.setAttribute('aria-pressed', 'false')
    cover.setAttribute('aria-pressed', String(!!next))
    Space.publish({selection}).catch(showError)
  }

  const label = done ? 'Mark as unread' : 'Mark as read'
  const mark = ui.button(label, actions.bind({
    name: id + (done ? '.unread' : '.read'),
    description: (label + ' · ' + title).slice(0, 512),
    action: 'task', args: {path, base: rev, box, edit: {done: !done}}
  }))
  const open = actions.noteLink(id + '.open', path, 'Open source', [from, to])
  // Keep the keyboard on the same book and action across unrelated updates.
  // A new source revision can put a different book at the old offset.
  for (const [action, control] of Object.entries({cover, mark, open})) {
    control.dataset.focus = JSON.stringify([path, rev, box, action])
  }
  const article = document.createElement('article')
  article.setAttribute('aria-label', title)
  article.append(cover, mark, open)
  return article
}

function choose(key, value) {
  settings[key] = value
  page = 0
  refresh()
}

let generation = 0
async function render(current) {
  const {source, filter, sort} = settings
  const {notes} = await Space.query('sources', {})
  const exists = notes.includes(source)
  const header = document.createElement('header')
  header.append(
    ui.filter('Source', exists ? notes : [source, ...notes], source, value => choose('source', value)),
    ui.filter('Filter', ['All', 'Unread'], filter, value => choose('filter', value)),
    ui.filter('Sort by', sortOptions, sort, value => choose('sort', value))
  )
  const books = []
  let cursor = 0, partial = false
  while (exists && cursor !== undefined) {
    const result = await Space.query('tasks', {
      note: source, filters: {folder:'', date:'Any date', status:filter === 'Unread' ? 'Open' : 'All tasks', group:'Note'},
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, cursor, limit: 200
    })
    if (current !== generation) return
    books.push(...result.items.map(book))
    partial ||= result.coverage.partial
    cursor = result.next
  }
  if (current !== generation) return
  const field = sort.toLowerCase()
  books.sort((a, b) => a[field].localeCompare(b[field]) || a.title.localeCompare(b.title))
  if (!books.some(b => selection?.path === b.path && selection.box === b.box && selection.title === b.title)) {
    selection = null
  }
  const actions = ui.controls(showError)
  const summary = document.createElement('p')
  summary.setAttribute('role', 'status')
  summary.textContent = books.length + (books.length === 1 ? ' book' : ' books')
  if (partial) summary.append(' · Results may be incomplete.')
  const grid = document.createElement('div')
  grid.className = 'shelves'
  const footer = document.createElement('footer')
  const size = 100
  page = Math.min(page, Math.max(0, Math.ceil(books.length / size) - 1))
  const start = page * size
  const changePage = offset => { page += offset; refresh() }
  if (page) footer.append(ui.button('Previous books', () => changePage(-1)))
  if (start + size < books.length) footer.append(ui.button('Next books', () => changePage(1)))
  for (const [index, item] of books.slice(start, start + size).entries()) grid.append(card(item, index + start, actions))

  const empty = !exists ? 'Choose a source note or create ' + source + ' with a list like “- [ ] Title — Author”.' :
    filter === 'Unread' ? 'No unread books. Choose All to see the rest.' :
    'Add a line like “- [ ] Title — Author” to ' + source + '.'
  await actions.publish({settings, selection, filters:{source, filter, sort, page}})
  if (current !== generation) return
  const active = document.hasFocus() ? document.activeElement : null
  const focus = active?.dataset.focus ?? active?.getAttribute('aria-label')
  shelf.replaceChildren(header, summary, books.length ? grid : ui.empty(empty), footer)
  if (focus) {
    const controls = shelf.querySelectorAll('select, [data-focus]')
    const match = Array.from(controls).find(control => (control.dataset.focus ?? control.getAttribute('aria-label')) === focus)
    match?.focus({preventScroll:true})
  }
}

function refresh() {
  const current = ++generation
  render(current).catch(error => { if (current === generation) showError(error) })
}

Space.subscribe(refresh)
refresh()
