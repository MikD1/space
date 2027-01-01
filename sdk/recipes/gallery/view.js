// Set settings.folder to a workspace folder. Set recursive to false for direct children.
// Set moveTo to another ordinary folder to offer a move for each visible photo.
const {ui, settings} = Space
const find = selector => document.querySelector(selector)
const photos = find('section')
const statusLine = find('[role=status]')
const alertLine = find('[role=alert]')
const previous = find('#previous')
const next = find('#next')
const pageSize = 8
let page = Space.filters?.page ?? 0
let images = []
let generation = 0
let returningTo = Space.opened?.path

find('h1').textContent = Space.name
find('#folder').textContent = settings.folder || 'Workspace'
previous.onclick = () => showPage(page - 1)
next.onclick = () => showPage(page + 1)

function report(error) {
  alertLine.textContent = error.message
}

async function showPage(requested, signal) {
  const draw = ++generation
  const pages = Math.ceil(images.length / pageSize)
  page = Math.max(0, Math.min(requested, pages - 1))
  const start = page * pageSize
  const actions = ui.controls(report)
  const cards = await Promise.all(images.slice(start, start + pageSize).map(async ({path,name}, index) => {
    const label = settings.folder ? path.slice(settings.folder.length + 1) : path
    const open = actions.bind({
      name:'photo' + index, description:('Open ' + path).slice(0,512), action:'open', args:{path}
    })
    const button = ui.button('', open)
    button.dataset.path = path
    if (Space.opened?.path === path) button.setAttribute('aria-current', 'true')
    button.setAttribute('aria-label', 'Open ' + label)
    // The button names the photo. The cover supplies a description only on failure.
    const cover = ui.cover(path, '')
    cover.id = 'cover' + index
    button.setAttribute('aria-describedby', cover.id)
    const caption = document.createElement('span')
    caption.textContent = label
    button.append(cover, caption)
    const card = document.createElement('div')
    card.append(button)
    if (typeof settings.moveTo === 'string') {
      const to = settings.moveTo ? settings.moveTo + '/' + name : name
      if (to !== path) {
        try {
          const {ref} = await Space.files.stat({path})
          const description = 'Move ' + label + ' to ' + (settings.moveTo || 'Workspace')
          const move = Space.files.move('move' + index,description.slice(0,512),{...ref,to})
          const control = ui.button('Move to ' + (settings.moveTo || 'Workspace'),actions.bind(move))
          control.classList.add('move-photo')
          control.setAttribute('aria-label',description)
          card.append(control)
        } catch (error) {
          if (draw === generation && !signal?.aborted) report(error)
        }
      }
    }
    return card
  }))

  // Only the current page needs actions and connected covers.
  if (draw !== generation || signal?.aborted) return
  try {
    await actions.publish({filters:{page}})
  } catch (error) {
    if (draw === generation && !signal?.aborted) report(error)
    return
  }
  if (draw !== generation || signal?.aborted) return
  const focusPath = document.activeElement?.dataset.path
  returningTo = undefined
  photos.replaceChildren(...cards)
  if (focusPath) cards.find(card => card.firstChild.dataset.path === focusPath)?.firstChild.focus({preventScroll:true})
  find('nav').hidden = pages <= 1
  find('#page').textContent = pages ? `${page + 1} of ${pages}` : ''
  previous.disabled = page === 0
  next.disabled = page + 1 >= pages
  statusLine.textContent = images.length
    ? `${images.length} ${images.length === 1 ? 'photo' : 'photos'}`
    : alertLine.textContent ? 'No photos to display.' : 'No photos in this folder.'
}

Space.watch({
  load: data => data.files.list({folder:settings.folder, recursive:settings.recursive}),
  render({items, errors}, signal) {
    images = items.filter(file => file.type === 'image')
    const selected = images.findIndex(file => file.path === returningTo)
    alertLine.textContent = errors.map(e => e.path + ' · ' + e.message).join(' · ')
    return showPage(selected < 0 ? page : Math.floor(selected / pageSize), signal)
  },
  error(error) {
    report(error)
    images = []
    return showPage(0)
  }
})
