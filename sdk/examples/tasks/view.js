const {ui} = Space
const find = selector => document.querySelector(selector)
const heading = find('h1'), count = find('.task-count'), date = find('time')
const alertBox = find('[role=alert]'), results = find('#results')
// A custom view reusing this script can provide only the filters it needs.
const initial = Space.settings
const settings = {folder:typeof initial.folder === 'string' && initial.folder.length <= 4096 ? initial.folder : ''}
const pageSize = 100
let previous = Space.filters?.previous ?? [], limit = Space.filters?.limit ?? pageSize
let cursor = Space.filters?.cursor ?? 0, opened = Space.opened
let generation = 0, displayed, midnight

function element(tag, ...children) {
  const node = document.createElement(tag)
  node.append(...children)
  return node
}

function showError(error) {
  alertBox.textContent = error.message || String(error)
}

function liveFilters() {
  return cursor || limit !== pageSize ? {...settings, cursor, limit, previous} : {...settings}
}

function change(patch) {
  Object.assign(settings, patch)
  opened = null
  previous = []
  cursor = 0
  limit = pageSize
  displayed = undefined
  results.replaceChildren()
  count.hidden = true
  window.scrollTo(0,0)
  Space.publish({settings, filters:liveFilters(), actions:[]}).catch(showError)
  refresh()
}

function choice(key, label, options, icon) {
  if (options.length) settings[key] = options.includes(initial[key]) ? initial[key] : options[0]
  const control = element('label')
  const value = element('span')
  const select = ui.menu(label, options, settings[key], next => change({[key]:next}))
  if (icon) control.append(ui.icon(icon))
  control.append(value, ui.icon('chevron'), select)
  const update = () => {
    select.value = settings[key]
    value.textContent = (key === 'group' ? 'By ' : '') + (settings[key] || 'Entire workspace')
    control.title = label + ' · ' + value.textContent
  }
  update()
  return {control, select, update}
}

const due = choice('date', 'Due date', ['Today', 'Tomorrow', 'Any date', 'No due date'])
const source = choice('folder', 'Source', [], 'folder')
const statusFilter = choice('status', 'Status', ['Open', 'Completed', 'All tasks'], 'filter')
const group = choice('group', 'Group by', ['Note', 'Due date', 'Heading'], 'layers')
heading.append(due.control)
find('.task-filters').append(source.control, statusFilter.control, group.control)

let folderOptions
function toolbar(folders) {
  heading.setAttribute('aria-label', Space.name)
  if (settings.folder && !folders.includes(settings.folder)) folders.push(settings.folder)
  const key = JSON.stringify(folders.sort())
  if (key !== folderOptions) {
    source.select.replaceChildren(new Option('Entire workspace', ''), ...folders.map(path => new Option(path, path)))
    folderOptions = key
  }
  for (const field of [due, source, statusFilter, group]) field.update()
  date.hidden = settings.date !== 'Today' && settings.date !== 'Tomorrow'
  if (!date.hidden) {
    date.dateTime = ui.day(settings.date === 'Tomorrow' ? 1 : 0)
    date.textContent = new Date(date.dateTime + 'T12:00:00').toLocaleDateString('en-US',
      {weekday:'short', day:'numeric', month:'long'})
  }
}

function command(actions, action, label) {
  return ui.button(label, actions.bind({name:action, description:label, action, args:{}}))
}

function savedOptions(actions) {
  const restore = command(actions, 'restoreSettings', 'Restore saved filters')
  restore.prepend(ui.icon('restore'))
  const label = 'Return to ' + (Space.builtIn ? 'built-in ' : '') + Space.viewName
  const options = element('div', restore, command(actions, 'openDefault', label))
  options.className = 'saved-options'
  return options
}

function incomplete(actions, coverage) {
  const notice = element('div')
  notice.className = 'index-coverage'
  notice.setAttribute('role','status')
  const {indexing, indexed, total, skipped} = coverage
  if (indexing) notice.append('Indexing… Results may be incomplete. ' + indexed + ' of ' + total)
  if (skipped.length) {
    const title = element('summary', 'Incomplete results · ' + skipped.length + ' skipped')
    const files = element('ul', ...skipped.map(path => element('li', path)))
    notice.append(element('details', title, files, command(actions, 'retryIndex', 'Retry')))
  }
  return notice
}

function dateLabel(value) {
  if (!value) return 'No due date'
  if (value === ui.day()) return 'Today'
  if (value === ui.day(1)) return 'Tomorrow'
  return new Date(value + 'T12:00:00').toLocaleDateString('en-US', {
    day:'numeric', month:'short', year:value.slice(0,4) === ui.day().slice(0,4) ? undefined : 'numeric'
  })
}

const title = path => path.split('/').at(-1).replace(/\.md$/i, '')
function groupsFor(items) {
  const groups = new Map()
  for (const item of items) {
    const key = settings.group === 'Note' ? item.path : settings.group === 'Heading' ? item.heading : item.due ?? ''
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }
  return [...groups].sort(([a],[b]) => !a ? 1 : !b ? -1 : a.localeCompare(b))
}

function groupTitle(name, duplicates) {
  if (settings.group === 'Heading') return element('h2', name || 'No heading')
  if (settings.group === 'Due date') return element('h2', dateLabel(name))
  const short = title(name)
  const label = element('span', duplicates.has(short) ? name.replace(/\.md$/i, '') : short)
  label.title = name
  return element('h2', ui.icon('note'), label)
}

function row(actions, item, id) {
  const {path, heading, rev, box, from} = item
  const context = [
    settings.group !== 'Note' && path.replace(/\.md$/i, ''),
    settings.group !== 'Heading' && heading !== title(path) && heading
  ].filter(Boolean).join(' · ')
  const line = actions.taskRow('task' + id, item, {context, compact:settings.date !== 'Any date', shortcuts:true})
  line.dataset.key = JSON.stringify([path, rev, box])
  if (opened?.path === path && opened.selection?.[0] === from) line.classList.add('source-hit')
  return line
}

// Keep each render below 2,000 actions and 1 MiB, including paths repeated
// in each action. Allow room for the calendar, saved controls and settings.
const encoder = new TextEncoder()
async function readTasks(current) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const now = new Date().toISOString()
  const items = []
  let next = cursor, coverage, bytes = 0
  while (items.length < limit) {
    const page = await Space.query('tasks',{filters:settings, timezone, now, limit:pageSize, cursor:next})
    if (current !== generation) return
    coverage = page.coverage
    for (const item of page.items) {
      const fields = [item.path, item.rev, item.text.slice(0,512)]
      bytes += 6 * (220 + encoder.encode(JSON.stringify(fields)).length)
      if (bytes > 900000) return {items, coverage, next:cursor + items.length, full:true}
      items.push(item)
    }
    next = page.next
    if (next === undefined) break
  }
  return {items, coverage, next, full:items.length >= 300}
}

function goTo(offset, size = pageSize) {
  cursor = offset
  limit = size
  window.scrollTo(0,0)
  refresh()
}

function pages(next, full) {
  const controls = element('footer')
  if (cursor) {
    controls.append(ui.button('Previous tasks', () => goTo(...previous.pop())))
  }
  if (next !== undefined) {
    if (full) controls.append(ui.button('Next tasks', () => {
      previous.push([cursor, limit])
      goTo(next)
    }))
    else controls.append(ui.button('Load more tasks', () => {
      limit += pageSize
      refresh()
    }))
  }
  controls.addEventListener('click', () => {
    for (const button of controls.children) button.disabled = true
  })
  return controls
}

async function render(current) {
  const [{folders, notes}, result] = await Promise.all([Space.query('sources'), readTasks(current)])
  if (current !== generation) return
  const {items, coverage, next, full} = result
  if (!items.length && cursor && !coverage.partial) return goTo(...previous.pop())
  toolbar(folders)
  const seen = new Set(), duplicates = new Set()
  for (const path of notes) {
    const name = title(path)
    if (seen.has(name)) duplicates.add(name)
    seen.add(name)
  }

  // Keep the focused control or date picker alive on unrelated updates.
  const signature = JSON.stringify([Space.saved, Space.viewName, ui.day(), liveFilters(), items,
    coverage.partial && coverage, next, [...duplicates]])
  if (signature === displayed) return
  const content = document.createDocumentFragment()
  const actions = ui.controls(showError)
  if (Space.saved) content.append(savedOptions(actions))
  if (coverage.partial) content.append(incomplete(actions, coverage))
  else if (!items.length) {
    const reset = ui.button('Show all tasks', () => change({folder:'',date:'Any date',status:'All tasks',group:'Note'}))
    content.append(element('div', ui.empty('No tasks match these filters.'), reset))
  }
  let id = cursor
  for (const [name, tasks] of groupsFor(items)) {
    const section = element('section', groupTitle(name, duplicates))
    for (const item of tasks) section.append(row(actions, item, id++))
    content.append(section)
  }
  if (cursor || next !== undefined) content.append(pages(next, full))
  // Publication revokes previous controls even if a newer query overtakes it.
  displayed = undefined
  await actions.publish({settings, filters:liveFilters()})
  if (current !== generation) return
  const active = document.activeElement
  const line = active?.closest('.space-task')
  const button = line && [...line.querySelectorAll('button,input')].indexOf(active)
  const restore = line && [...content.querySelectorAll('.space-task')].find(node => node.dataset.key === line.dataset.key)
  results.replaceChildren(content)
  if (restore && button >= 0 && !active.closest('dialog')) {
    restore.querySelectorAll('button,input')[button]?.focus({preventScroll:true})
  }
  count.hidden = false
  count.textContent = (cursor ? cursor + 1 + '–' : '') + (cursor + items.length) +
    (next !== undefined || coverage.partial ? '+' : '')
  displayed = signature
}

function refresh() {
  const current = ++generation
  alertBox.textContent = ''
  render(current).catch(error => {
    if (current !== generation) return
    for (const button of results.querySelectorAll(':scope > footer button')) button.disabled = false
    showError(error)
  })
}

function watchMidnight() {
  clearTimeout(midnight)
  const now = new Date()
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  midnight = setTimeout(() => { refresh(); watchMidnight() }, tomorrow - now + 20)
}

Space.subscribe(refresh)
document.addEventListener('visibilitychange', () => { refresh(); watchMidnight() })
watchMidnight()
refresh()
