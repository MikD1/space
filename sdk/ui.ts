import { taskControls, type TaskItem } from './task.ts'
import type { Binding, ViewState } from '../shared/bridge.ts'

type Bridge = {
  invoke(event: Event, name: string): Promise<unknown>
  publish(state: Partial<ViewState>): Promise<unknown>
  query(action: string, args: Record<string, unknown>): Promise<unknown>
}
type Click = (event: MouseEvent) => void
type Option = string | {value: string, label: string}
type Child = string | Node
type Preview = {base64: string, mime: string}

// DOM controls are optional. The only connection to the host is the same public
// API available to hand-written components.
export function createUI(Space: Bridge, actionsVersion: () => number) {
  function element<K extends keyof HTMLElementTagNameMap>(tag: K, name: string, ...content: Child[]) {
    const node = document.createElement(tag)
    node.className = 'space-' + name
    node.append(...content)
    return node
  }

  const paths = {
    note: 'M6 2h8l5 5v15H5V2z M14 2v6h5 M9 12h6 M9 16h6',
    calendar: 'M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 14h1 M12 14h1 M8 17h1',
    postpone: 'M21 11a9 9 0 1 0-10 10 M12 6v6l3 2 M15 18l3-3 3 3 M18 15v7',
    filter: 'M3 5h18 M6 12h12 M9 19h6',
    folder: 'M3 6q0-2 2-2h4l3 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2z',
    layers: 'M12 3 2 8l10 5 10-5z M2 12l10 5 10-5 M2 16l10 5 10-5',
    chevron: 'm6 9 6 6 6-6',
    restore: 'M3 11a9 9 0 1 1 2.4 7 M3 4v7h7',
    check: 'M4 12l5 5L20 6',
    close: 'M5 5l14 14 M19 5L5 19',
    book: 'M5 19V5q0-2 2-2h12v18H7q-2 0-2-2t2-2h12 M9 7h6'
  }
  function icon(name: keyof typeof paths) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.classList.add('space-icon')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('fill', 'none')
    svg.setAttribute('stroke', 'currentColor')
    svg.setAttribute('stroke-width', '1.75')
    svg.setAttribute('stroke-linecap', 'round')
    svg.setAttribute('stroke-linejoin', 'round')
    const line = document.createElementNS(svg.namespaceURI, 'path')
    line.setAttribute('d', paths[name])
    svg.append(line)
    return svg
  }

  function button(label: string, click: Click) {
    const control = element('button', 'button', label)
    control.type = 'button'
    control.addEventListener('click', click)
    return control
  }

  function iconButton(name: keyof typeof paths, label: string, click: Click) {
    const control = button('', click)
    control.classList.add('space-icon-button')
    control.setAttribute('aria-label', label)
    control.title = label
    control.append(icon(name))
    return control
  }

  function checkbox(label: string, checked: boolean, click: Click) {
    const control = element('input', 'checkbox')
    control.type = 'checkbox'
    control.checked = checked
    control.setAttribute('aria-label', label)
    control.addEventListener('click', click)
    return control
  }

  function menu(label: string, options: Option[], selected: string, change: (value: string) => void) {
    const control = element('select', 'menu')
    control.setAttribute('aria-label', label)
    for (const option of options) {
      const {value, label} = typeof option === 'string' ? {value: option, label: option} : option
      control.add(new Option(label, value))
    }
    control.value = selected
    control.addEventListener('change', () => change(control.value))
    return control
  }

  function filter(...args: Parameters<typeof menu>) {
    return element('label', 'filter', args[0], menu(...args))
  }

  function list(children: Child[]) {
    return element('ul', 'list', ...children.map(child => element('li', 'item', child)))
  }

  function empty(message: string) {
    const status = element('p', 'empty', message)
    status.setAttribute('role', 'status')
    return status
  }

  async function imagePreview(note: string, path: string, alt: string) {
    const {mime, base64} = await Space.query('attachment', {note, path}) as Preview
    const img = element('img', 'image')
    img.alt = alt
    img.src = 'data:' + mime + ';base64,' + base64
    return img
  }

  function day(offset = 0) {
    const date = new Date()
    date.setDate(date.getDate() + offset)
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(value => String(value).padStart(2, '0')).join('-')
  }

  // One listener per frame. A refresh may remove a row without closing its
  // dialog, so look up the open pickers without retaining any row elements.
  function placeCalendars() {
    for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog.space-anchored[open]')) {
      const anchor = dialog.previousElementSibling
      if (!anchor) continue
      const {left, top, bottom} = anchor.getBoundingClientRect()
      const maxLeft = document.documentElement.clientWidth - dialog.offsetWidth - 6
      const maxTop = innerHeight - dialog.offsetHeight - 6
      const y = bottom + 7 <= maxTop ? bottom + 7 : top - dialog.offsetHeight - 7
      dialog.style.left = Math.max(6, Math.min(left, maxLeft)) + 'px'
      dialog.style.top = Math.max(6, Math.min(y, maxTop)) + 'px'
    }
  }
  window.addEventListener('resize', placeCalendars)

  // Create one registry per render. Repeated rows may share a declaration,
  // but a different operation must always have its own name.
  function controls(onError: (error: unknown) => void) {
    const actions = new Map<string, Binding>()
    let published: number | undefined
    const stale = () => Error('These controls have changed. Use the refreshed view.')

    async function publish(state: Partial<ViewState> = {}) {
      // Revoke the previous render before waiting for a host reply. A dialog
      // belonging to that render must not be able to publish over its successor.
      if (published !== undefined && published !== actionsVersion()) throw stale()
      const request = Space.publish({...state, actions: [...actions.values()]})
      published = actionsVersion()
      await request
    }

    function bind(declaration: Binding) {
      const {name} = declaration
      const signature = JSON.stringify(declaration)
      const previous = actions.get(name)
      if (previous && JSON.stringify(previous) !== signature) {
        throw Error('Conflicting action name ' + name)
      }
      actions.set(name, JSON.parse(signature))
      return (event: Event) => {
        if (published !== actionsVersion() || JSON.stringify(actions.get(name)) !== signature) {
          onError(stale())
          return
        }
        return Space.invoke(event, name).catch(onError)
      }
    }

    function noteLink(name: string, path: string, label: string, selection?: [number, number], base?: string) {
      const link = button(label, bind({
        name, description: ('Open ' + label).slice(0, 512), action: 'open', args: {path, selection, base}
      }))
      link.classList.add('space-link')
      link.title = path
      return link
    }

    function taskRow(id: string, item: TaskItem, options: {
      context?: string, compact?: boolean, shortcuts?: boolean
    } = {}) {
      const {path, rev: base, box, done, due, text} = item
      const {label, toggle, source} = taskControls(item)
      const edit = (name: string, description: string, edit: object) => bind({
        name: id + '.' + name, description: description.slice(0, 512), action: 'task', args: {path, base, box, edit}
      })
      const complete = edit(done ? 'reopen' : 'complete', label, toggle)
      const check = checkbox(label, done, event => {
        // Wait for the observed source revision before showing a changed box.
        event.preventDefault()
        void complete(event)
      })
      const link = noteLink(id + '.open', path, text || 'Untitled task', source, base)
      link.setAttribute('aria-label', text || 'Untitled task')
      const context = options.context ?? path.replace(/\.md$/i, '')
      if (context) link.append(element('small', 'source', context))

      const dialog = element('dialog', 'calendar')
      dialog.setAttribute('aria-label', 'Set due date')
      const date = element('input', 'input')
      date.type = 'date'
      date.min = '0001-01-01'
      date.max = '9999-12-31'
      date.required = true
      date.setAttribute('aria-label', 'Due date')
      let submit: (event: Event) => void
      const apply = button('Apply date', event => { submit(event); dialog.close() })
      apply.disabled = true
      // Bind the exact date first. The later Apply click alone invokes it.
      async function prepare() {
        apply.disabled = true
        const value = date.value
        const previous = actions.delete(id + '.date')
        if (!date.validity.valid || value === due) {
          if (previous) await publish()
          return
        }
        const commit = edit('date', 'Set date to ' + value + ' for ' + text, {due: value})
        await publish()
        if (value === date.value && dialog.open) {
          submit = commit
          apply.disabled = false
        }
      }
      date.addEventListener('input', () => { void prepare().catch(onError) })
      date.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !apply.disabled) {
          event.preventDefault()
          submit(event)
          dialog.close()
        }
      })
      dialog.addEventListener('close', () => {
        open.setAttribute('aria-expanded', 'false')
        if (dialog.isConnected && actions.delete(id + '.date')) void publish().catch(onError)
      })
      dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close()
      })
      const today = day(), tomorrow = day(1)
      if (options.shortcuts) {
        dialog.classList.add('space-anchored')
        for (const [label, value] of [['Today', today], ['Tomorrow', tomorrow]]) {
          const set = value === due ? undefined : edit(label.toLowerCase(), 'Set date to ' + value + ' for ' + text, {due: value})
          const shortcut = button(label, event => {
            void set?.(event)
            dialog.close()
          })
          shortcut.setAttribute('aria-pressed', String(value === due))
          shortcut.prepend(icon(label === 'Today' ? 'calendar' : 'postpone'))
          const hint = element('span', 'hint', new Date(value + 'T12:00:00').toLocaleDateString('en-US',
            {day:'numeric', month:'short'}))
          hint.setAttribute('aria-hidden', 'true')
          shortcut.append(hint)
          dialog.append(shortcut)
        }
      } else dialog.append(date, apply)
      if (due) {
        const remove = edit('clear', 'Remove date from ' + text, {due: null})
        dialog.append(button('Remove date', event => { void remove(event); dialog.close() }))
      }
      if (options.shortcuts) dialog.append(element('footer', 'calendar-fields', date, apply))
      dialog.append(button('Cancel', () => dialog.close()))
      const open = iconButton('calendar', due ? 'Change due date' : 'Set due date', () => {
        date.value = due ?? today
        open.setAttribute('aria-expanded', 'true')
        dialog.showModal()
        if (options.shortcuts) placeCalendars()
        void prepare().catch(onError)
      })
      open.setAttribute('aria-haspopup', 'dialog')
      open.setAttribute('aria-expanded', 'false')
      if (due) {
        open.title = due
        if (due <= today) open.classList.add(due === today ? 'today' : 'late')
      }
      if (options.compact) open.classList.add('compact')
      else open.append(due === today ? 'Today' : due === tomorrow ? 'Tomorrow' : due ?? 'No due date')
      const calendar = element('div', 'date', open, dialog)
      if (due && !done) {
        calendar.append(iconButton('postpone', 'Postpone one day', edit('postpone', 'Postpone ' + text, {postpone: true})))
      }
      return element('div', 'task', check, link, calendar)
    }

    return {bind, noteLink, taskRow, publish}
  }

  return {
    button, checkbox, filter, menu, icon, iconButton, list, empty, controls, imagePreview, day,
    heading: (label: string) => element('h2', 'heading', label),
    card: (...children: Child[]) => element('article', 'card', ...children)
  }
}
