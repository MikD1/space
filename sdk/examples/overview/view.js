const {ui} = Space
const overview = document.querySelector('#overview')
let folder = Space.settings.folder ?? 'Projects'
let cursor = Space.filters?.cursor ?? 0

function showError(error) {
  document.querySelector('[role=alert]').textContent = error.message || String(error)
}

function groupTasks(tasks) {
  // The calendar week ends on Sunday in the browser's time zone.
  const today = ui.day()
  const sunday = ui.day((7 - new Date().getDay()) % 7)
  const periods = new Map([['Today', []], ['Later this week', []], ['Other times', []]])
  const notes = new Map()
  for (const task of tasks) {
    const {due, path} = task
    const period = due === today ? 'Today' : due > today && due <= sunday ? 'Later this week' : 'Other times'
    periods.get(period).push(task)
    if (!notes.has(path)) notes.set(path, [])
    notes.get(path).push(task)
  }
  return {periods, notes}
}

let generation = 0
async function render(current) {
  const size = 100
  const filters = {folder, status:'Open', date:'Any date', group:'Note'}
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const [{folders}, {items, coverage, next}] = await Promise.all([
    Space.query('sources', {}),
    Space.query('tasks', {filters, timezone, limit:size, cursor})
  ])
  if (current !== generation) return
  if (cursor && !items.length && !coverage.partial) {
    cursor = Math.max(0, cursor - size)
    return refresh()
  }
  const options = [{value:'', label:'Entire workspace'}, ...folders]
  if (folder && !folders.includes(folder)) options.push(folder)
  const source = ui.filter('Source', options, folder, value => {
    folder = value
    cursor = 0
    refresh()
  })
  const content = document.createDocumentFragment()
  content.append(source)
  if (coverage.partial) {
    const status = ui.empty(coverage.indexing ? 'Indexing… Results may be incomplete.' :
      'Results may be incomplete. Skipped ' + coverage.skipped.join(', '))
    status.classList.add('coverage')
    content.append(status)
  }
  const actions = ui.controls(showError)
  if (items.length) {
    // The two occurrences of a row share a name and a revision-checked operation.
    const ids = new Map(items.map((item, index) => [item, 'task' + (cursor + index)]))
    const rows = tasks => ui.list(tasks.map(item => actions.taskRow(ids.get(item), item)))
    const {periods, notes} = groupTasks(items)
    for (const [period, tasks] of periods) {
      const heading = ui.heading(period)
      const count = document.createElement('small')
      count.textContent = tasks.length
      heading.append(count)
      content.append(heading, tasks.length ? rows(tasks) : ui.empty('No tasks in this group.'))
    }
    content.append(ui.heading('By project'))
    for (const [path, tasks] of notes) {
      const heading = document.createElement('h3')
      heading.textContent = path.replace(/\.md$/i, '')
      content.append(heading, rows(tasks))
    }
  } else if (!coverage.partial) {
    content.append(ui.empty('No open tasks. Add a checkbox to a note or choose another source.'))
  }
  if (cursor || next !== undefined) {
    const footer = document.createElement('footer')
    footer.append('Tasks ' + (cursor + 1) + '–' + (cursor + items.length))
    if (cursor) footer.append(ui.button('Previous tasks', () => { cursor -= size; refresh() }))
    if (next !== undefined) footer.append(ui.button('Next tasks', () => { cursor = next; refresh() }))
    content.append(footer)
  }
  await actions.publish({settings: {folder}, filters:{...filters, cursor}})
  if (current !== generation) return
  const focusSource = document.activeElement.getAttribute('aria-label') === 'Source'
  overview.replaceChildren(content)
  if (focusSource) source.querySelector('select').focus()
}

function refresh() {
  const current = ++generation
  render(current).catch(error => { if (current === generation) showError(error) })
}

function watchMidnight() {
  const now = new Date()
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  setTimeout(() => { refresh(); watchMidnight() }, tomorrow - now + 20)
}

Space.subscribe(refresh)
watchMidnight()
refresh()
