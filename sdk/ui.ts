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

    function noteLink(name: string, path: string, label: string, selection?: [number, number]) {
      const link = button(label, bind({
        name, description: ('Open ' + label).slice(0, 512), action: 'open', args: selection ? {path, selection} : {path}
      }))
      link.classList.add('space-link')
      link.title = path
      return link
    }

    function taskRow(id: string, item: TaskItem) {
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
      const link = noteLink(id + '.open', path, text || 'Untitled task', source)
      link.setAttribute('aria-label', text || 'Untitled task')
      link.append(element('small', 'source', path.replace(/\.md$/i, '')))

      const dialog = element('dialog', 'calendar')
      dialog.setAttribute('aria-label', 'Set due date')
      const date = element('input', 'input')
      date.type = 'date'
      date.min = '0001-01-01'
      date.max = '9999-12-31'
      date.required = true
      date.setAttribute('aria-label', 'Due date')
      let submit: Click
      const apply = button('Apply date', event => { submit(event); dialog.close() })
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
      dialog.addEventListener('close', () => {
        if (dialog.isConnected && actions.delete(id + '.date')) void publish().catch(onError)
      })
      dialog.append(date, apply)
      if (due) {
        const remove = edit('clear', 'Remove date from ' + text, {due: null})
        dialog.append(button('Remove date', event => { void remove(event); dialog.close() }))
      }
      dialog.append(button('Cancel', () => dialog.close()))
      const open = iconButton('calendar', due ? 'Change due date' : 'Set due date', () => {
        date.value = due ?? day()
        dialog.showModal()
        void prepare().catch(onError)
      })
      if (due) {
        open.title = due
        if (due <= day()) open.classList.add(due === day() ? 'today' : 'late')
      }
      open.append(due === day() ? 'Today' : due === day(1) ? 'Tomorrow' : due ?? 'No due date')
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
