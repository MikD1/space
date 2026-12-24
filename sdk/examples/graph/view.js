'use strict'

const $ = selector => document.querySelector(selector)
const canvas = $('#canvas'), panel = $('#panel'), options = $('#options')
const query = $('#query'), results = $('#results')
const settings = Space.settings, saved = Space.filters ?? {}
const title = path => path.split('/').at(-1).replace(/\.md$/i,'')
const label = (n,word) => n + ' ' + word + (n === 1 ? '' : 's')
const clamp = (x,min,max) => Math.min(max,Math.max(min,x))
const controls = [...options.querySelectorAll('input')]
const pageSize = 40, nodeLimit = 180
let selected = settings.source ?? null, pending
let scope = selected && settings.scope === 'local' ? 'local' : 'all'
let direction = settings.direction === 'out' ? 'out' : 'in'
let zoom = clamp(saved.zoom || 1,.5,5), panX = saved.panX ?? 0, panY = saved.panY ?? 0
let scroll = saved.scroll ?? 0, cursor = saved.cursor ?? 0, collapsed = new Set(saved.collapsed)
let notes = new Map(), partial = true, startup = 'paths'
let nodes = new Map(), edges = [], layoutKey, previousLayout = saved.layout, motion, drag
let sample = saved.sample ?? []
let bindings, generation = 0, publication = 0
const measure = document.createElement('canvas').getContext('2d')

function element(tag,cls,...children) {
  const node = document.createElement(tag)
  node.className = cls
  node.append(...children)
  return node
}

function svg(tag,attrs) {
  const node = document.createElementNS(canvas.namespaceURI,tag)
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value)
  return node
}

function button(name,cls,click) {
  const node = element('button',cls,name)
  node.onclick = click
  return node
}

function showError(error) {
  $('#error span').textContent = error.message || String(error)
  $('#error').hidden = false
}

function index(paths,items) {
  const counts = new Map()
  notes = new Map(paths.sort().map(path => {
    const name = title(path)
    counts.set(name,(counts.get(name) || 0) + 1)
    return [path,{path,name,in:new Map(),out:new Map(),missing:new Map(),neighbors:new Set()}]
  }))
  for (const note of notes.values()) {
    note.label = counts.get(note.name) === 1 ? note.name : note.path.replace(/\.md$/i,'')
  }
  function add(map,path,item) {
    if (!map.has(path)) map.set(path,[])
    map.get(path).push(item)
  }
  for (const item of items) {
    const source = notes.get(item.source), target = notes.get(item.target)
    if (!source) continue
    if (!target) {
      add(source.missing,item.target,item)
      continue
    }
    source.neighbors.add(target.path)
    target.neighbors.add(source.path)
    add(source.out,target.path,item)
    add(target.in,source.path,item)
  }
  // The index can report a rename before the host receives its move record.
  // Keep the source for remapping, without showing actions for an unavailable note.
  if (selected && !notes.has(selected)) {
    pending = {source:selected,scope}
    selected = null
    scope = 'all'
  }
  if (pending) {
    if (notes.has(pending.source)) {
      selected = pending.source
      scope = pending.scope
      pending = null
    } else showError(Error('Note unavailable: ' + pending.source))
  }
}

// On startup, expose all paths to search before the links have finished loading.
// Later refreshes replace the map and both lists together, after the last page.
async function refresh() {
  const current = ++generation
  $('#error').hidden = true
  try {
    const {notes:paths} = await Space.query('sources')
    if (current !== generation) return
    if (startup === 'paths') {
      index(paths,[])
      startup = 'links'
      $('#scan').textContent = 'Loading links…'
      if (!results.hidden) search()
    }
    const items = []
    let next, coverage
    do {
      const page = await Space.query('links',{cursor:next,limit:200})
      if (current !== generation) return
      items.push(...page.items)
      next = page.next
      coverage = page.coverage
      if (next !== undefined && startup) {
        $('#scan').textContent = 'Loading links… ' + items.length
        // A preview on Back could discard a later page of mentions or a dragged layout.
        if (!layoutKey && !Space.filters) {
          index(paths,items)
          render()
        }
      }
    } while (next !== undefined)
    startup = null
    partial = coverage.partial
    $('#scan').textContent = partial ? [
      'Results may be incomplete.',
      coverage.indexing ? 'Indexing notes…' : '',
      coverage.skipped.length ? 'Skipped ' + coverage.skipped.join(', ') : ''
    ].join(' ') : ''
    index(paths,items)
    render()
    if (!results.hidden) search()
  } catch (error) {
    if (current !== generation) return
    $('#scan').textContent = 'Results may be incomplete.'
    showError(error)
  }
}

function graphSettings() {
  const value = {panel:!panel.hidden,scope,direction}
  if (selected) value.source = selected
  if (pending) Object.assign(value,pending)
  for (const input of controls) {
    value[input.id] = input.type === 'checkbox' ? input.checked : Number(input.value)
  }
  return value
}

function filters() {
  const layout = scope === 'all' ? Array.from(nodes.values(),n => [n.x,n.y]) : undefined
  return {zoom,panX,panY,cursor,scroll,collapsed:[...collapsed],layout,sample}
}

function publishPosition() {
  if (startup !== 'paths') Space.publish({filters:filters()}).catch(showError)
}

function render() {
  $('#togglePanel').setAttribute('aria-expanded',!panel.hidden)
  if (startup === 'paths') return
  const active = document.activeElement
  const focusKey = active?.dataset.key
  const activeNode = active?.dataset.id
  const current = ++publication
  const actions = []
  function bind(name,description,args) {
    actions.push({name,description:description.slice(0,512),action:'open',args})
    return event => {
      if (current === publication && bindings) Space.invoke(event,name).catch(showError)
    }
  }
  buildMap()
  const direct = new Map()
  if (selected) direct.set(selected,bind('open','Open '+selected,{path:selected}))
  if ($('#direct').checked) {
    for (const path of nodes.keys()) {
      if (path !== selected) direct.set(path,bind('node'+direct.size,'Open '+path,{path}))
    }
  }
  panel.replaceChildren()
  if (selected && !panel.hidden) renderPanel(bind,direct.get(selected))
  $('#all').setAttribute('aria-pressed',scope === 'all')
  $('#local').setAttribute('aria-pressed',scope === 'local')
  $('#local').disabled = !selected
  $('#orphans').disabled = $('#spacing').disabled = scope === 'local'
  draw()
  if (activeNode) nodes.get(activeNode)?.group.focus({preventScroll:true})
  const selection = selected ? {path:selected} : null
  bindings = direct
  Space.publish({settings:graphSettings(),selection,filters:filters(),actions}).then(() => {
    if (current !== publication) return
    for (const control of panel.querySelectorAll('#open,.passage')) control.disabled = false
    if (focusKey && document.activeElement === document.body && document.hasFocus()) {
      const match = [...panel.querySelectorAll('button')].find(item => item.dataset.key === focusKey)
      match?.focus({preventScroll:true})
    }
  }).catch(showError)
}

function choose(path,focus) {
  closeSearch()
  if (!path) scope = 'all'
  const note = notes.get(path)
  if (note && !note.neighbors.size) $('#orphans').checked = true
  if (selected !== path || pending) {
    if (pending) $('#error').hidden = true
    pending = null
    selected = path
    direction = note && !note.in.size && (note.out.size || note.missing.size) ? 'out' : 'in'
    cursor = scroll = 0
    collapsed.clear()
    if (scope === 'local') resetZoom()
    render()
  }
  if (focus === 'node') nodes.get(path)?.group.focus({preventScroll:true})
  if (focus === 'query' || focus === 'panel') {
    const node = nodes.get(path)
    if (node && (node.left < 35 || node.top < 70 || node.left > canvas.clientWidth-35 || node.top > canvas.clientHeight-70)) {
      panX += canvas.clientWidth/2 - node.left
      panY += canvas.clientHeight/2 - node.top
      draw()
      publishPosition()
    }
    if (focus === 'query') query.focus({preventScroll:true})
    else $('#tabs [aria-selected=true]')?.focus({preventScroll:true})
  }
}

function clearSelection() {
  if ((selected || pending) && scope === 'all') {
    choose(null)
    canvas.focus({preventScroll:true})
  }
}

// Only the toggle controls panel visibility, including when there is no selection.
$('#togglePanel').onclick = () => {
  panel.hidden = !panel.hidden
  render()
}

function renderPanel(bind,openNote) {
  const note = notes.get(selected)
  panel.append($('#details').content.cloneNode(true))
  panel.dataset.dir = direction
  $('#noteName').textContent = note.name
  $('#notePath').textContent = selected
  $('#open').onclick = openNote
  $('#open').dataset.key = selected
  const list = $('#list')
  for (const tab of panel.querySelectorAll('[role=tab]')) {
    const dir = tab.dataset.dir
    tab.querySelector('.count').textContent = note[dir].size
    tab.setAttribute('aria-selected',direction === dir)
    tab.tabIndex = direction === dir ? 0 : -1
    tab.dataset.key = dir
    if (direction === dir) list.setAttribute('aria-labelledby',tab.id)
    tab.onclick = () => {
      if (dir === direction) return
      direction = dir
      cursor = scroll = 0
      collapsed.clear()
      render()
      $('#tabs [aria-selected=true]').focus()
    }
    tab.onkeydown = event => {
      if (!['ArrowRight','ArrowLeft','Home','End'].includes(event.key)) return
      event.preventDefault()
      const other = dir === 'in' ? '#outgoing' : '#incoming'
      $(event.key === 'Home' ? '#incoming' : event.key === 'End' ? '#outgoing' : other).click()
    }
  }

  const map = note[direction]
  const missing = direction === 'out' ? note.missing : new Map()
  const count = groups => [...groups.values()].reduce((sum,rows) => sum + rows.length,0)
  const confirmed = count(map), total = confirmed + count(missing)
  if (cursor >= total) cursor = 0
  if (!confirmed) {
    const noun = direction === 'in' ? 'backlinks' : 'outgoing links'
    const message = partial ? 'Results may be incomplete.' :
      direction === 'in' ? 'No other note links to this one.' : 'This note links to no other existing notes.'
    list.append(element('div','empty',element('h2','','No '+noun+(partial?' found yet':'')),element('p','',message)))
  } else {
    const summary = element('div','',label(map.size,'note')+' · '+label(confirmed,'mention'))
    summary.id = 'summary'
    list.append(summary)
  }

  // Page by mention, even when a single source fills more than one page.
  let start = 0, missingShown = false
  for (const [path,links] of [...map,...missing]) {
    const items = links.slice(Math.max(0,cursor-start),Math.max(0,cursor+pageSize-start))
    start += links.length
    if (!items.length) continue
    const group = element('section','group')
    group.dataset.group = path
    const snips = element('div','snips')
    if (missing.has(path)) {
      group.classList.add('missing')
      if (!missingShown) group.append(element('h2','','Unresolved links'))
      missingShown = true
      group.append(element('code','',path))
    } else {
      const name = button('','name',() => choose(path,'panel'))
      name.dataset.key = 'note:'+path
      name.title = 'Show '+path+' on the graph'
      name.append(Space.ui.icon('note'),element('span','',element('strong','',title(path)),element('small','',path)))
      const fold = button('','fold',() => {
        if (collapsed.has(path)) collapsed.delete(path)
        else collapsed.add(path)
        render()
      })
      const chevron = svg('svg',{viewBox:'0 0 24 24',class:'icon','aria-hidden':true})
      chevron.append(svg('path',{d:'m6 9 6 6 6-6'}))
      fold.append(chevron)
      fold.dataset.key = 'fold:'+path
      fold.setAttribute('aria-label',(collapsed.has(path)?'Expand ':'Collapse ')+title(path))
      fold.setAttribute('aria-expanded',!collapsed.has(path))
      group.append(element('div','group-head',name,fold))
      group.onpointerenter = () => highlight(path)
      group.onpointerleave = () => highlight()
    }
    if (missing.has(path) || !collapsed.has(path)) {
      for (const link of items) {
        const {source,rev,from,to,excerpt,highlight:at,length} = link
        const open = bind('mention'+start+'-'+from,'Open passage in '+source,{path:source,selection:[from,to],base:rev})
        const passage = button('','passage',open)
        passage.disabled = true
        passage.dataset.key = JSON.stringify([source,rev,from,to])
        passage.title = 'Open passage in '+source
        passage.append(excerpt.slice(0,at),element('mark','',excerpt.slice(at,at+length)),excerpt.slice(at+length))
        snips.append(passage)
      }
      group.append(snips)
    }
    list.append(group)
    if (start >= cursor+pageSize) break
  }
  if (total > pageSize) {
    const change = delta => {
      cursor += delta
      scroll = 0
      collapsed.clear()
      render()
      $('#tabs [aria-selected=true]').focus()
    }
    const prev = button('Previous','',() => change(-pageSize))
    const next = button('Next','',() => change(pageSize))
    prev.disabled = cursor === 0
    next.disabled = cursor + pageSize >= total
    list.append(element('div','pager',prev,(cursor+1)+'–'+Math.min(total,cursor+pageSize)+' of '+total,next))
  }
  list.scrollTop = scroll
  list.onscroll = () => {
    if (!list.isConnected) return
    scroll = list.scrollTop
    publishPosition()
  }
}

// The map is a bounded projection. Search and both lists always use all notes.
function buildMap() {
  const local = scope === 'local'
  const note = notes.get(selected)
  const orphans = $('#orphans').checked
  const paths = local ? [...new Set([selected,...note.neighbors])] :
    [...notes.keys()].filter(path => orphans || path === selected || notes.get(path).neighbors.size)
  const total = paths.length
  let visible = paths
  if (local) visible = paths.slice(0,nodeLimit)
  else if (total > nodeLimit) {
    // Sample connected notes first, retaining alphabetical order within each group.
    const connected = path => Number(notes.get(path).neighbors.size > 0)
    paths.sort((a,b) => connected(b)-connected(a))
    // Keep the current sample and order, replacing only slots needed for a new neighborhood.
    const priority = note ? [selected,...note.neighbors].slice(0,nodeLimit) : []
    const chosen = new Set(priority)
    for (const path of [...sample.map(i=>paths[i]),...paths]) {
      if (chosen.size >= nodeLimit) break
      if (path) chosen.add(path)
    }
    sample = []
    visible = paths.filter((path,i) => {
      if (!chosen.has(path)) return false
      sample.push(i)
      return true
    })
  }

  const included = new Set(visible)
  const pairs = []
  for (const path of visible) {
    for (const target of notes.get(path).out.keys()) {
      if (!included.has(target)) continue
      const both = target !== path && notes.get(target).out.has(path)
      if (!both || target >= path) pairs.push([path,target,both])
    }
  }
  const key = JSON.stringify([scope,visible,pairs,$('#spacing').value])
  if (key !== layoutKey) {
    cancelAnimationFrame(motion)
    layoutKey = key
    $('#nodes').replaceChildren()
    $('#edges').replaceChildren()
    nodes = new Map(visible.map((path,i) => {
      const group = svg('g',{class:'node',role:'button','data-id':path,'aria-label':path,tabindex:0})
      const ring = svg('circle',{class:'ring'})
      const orb = svg('circle',{class:'orb'})
      const text = svg('text',{class:'label','text-anchor':'middle'})
      group.append(svg('circle',{class:'glass',r:total>50?8:14}),ring,orb,text)
      $('#nodes').append(group)
      const angle = local ? 2*Math.PI*(i-1)/Math.max(1,visible.length-1)-Math.PI/2 : i*2.4
      const r = local ? Number(i>0)*.86 : 400*Math.sqrt(i/visible.length)
      return [path,{group,ring,orb,text,path,x:r*Math.cos(angle),y:r*Math.sin(angle),vx:0,vy:0}]
    }))
    edges = pairs.map(([a,b,both]) => {
      const line = svg('path',{class:'edge'})
      line.dataset.a = a
      line.dataset.b = b
      $('#edges').append(line)
      return {a:nodes.get(a),b:nodes.get(b),line,both}
    })
    if (!local) arrange()
    previousLayout = null
  }
  $('#empty').hidden = !!total
  $('#empty').textContent = notes.size ? 'No connected notes. Show isolated notes in Graph settings.' :
    'No notes yet. Create a Markdown note in Files.'
  const stats = total > visible.length ? 'Showing '+visible.length+' of '+label(total,'note') :
    label(total,'note')+' · '+label(edges.length,'connection')
  const hint = $('#direct').checked ? 'Click a note to open it' : selected ?
    local ? 'Only direct connections' : 'Enter to open · Click the background to clear' : 'Select a note to see its connections'
  const legend = $('#legend')
  legend.replaceChildren(element('span','stats',stats))
  const folders = [...new Set(visible.map(folder))].sort()
  if ($('#folderColors').checked && folders.length <= 8 && folders.join('').length < 64 && canvas.clientWidth > 840) {
    const groups = element('div','groups')
    for (const name of folders) {
      const dot = element('i','dot')
      dot.style.backgroundColor = color(name)
      groups.append(element('span','',dot,name || '/'))
    }
    legend.append(groups)
  } else legend.append(element('span','hint',hint))
}

const folder = path => path.includes('/') ? path.split('/')[0] : ''
function color(name) {
  let index = 0
  for (const char of name) index = (31*index + char.charCodeAt(0)) % 360
  return 'hsl('+index+' 54% 51%)'
}

// A deterministic spring layout, in world units independent of canvas size.
let spanX = 1, spanY = 1
function step(amount,fixed) {
  const points = [...nodes.values()]
  const dense = points.length > 50
  const rest = (dense ? 54 : 128) * Number($('#spacing').value) / 100
  for (let i=0;i<points.length;i++) {
    const a = points[i]
    a.vx -= a.x*.012
    a.vy -= a.y*.024
    for (let j=0;j<i;j++) {
      const b = points[j], dx = a.x-b.x, dy = a.y-b.y
      const squared = dx*dx+dy*dy+30
      const repel = Math.min((dense ? 3900 : 39500)/squared,16)/Math.sqrt(squared)
      a.vx += dx*repel
      a.vy += dy*repel
      b.vx -= dx*repel
      b.vy -= dy*repel
    }
  }
  for (const {a,b} of edges) {
    const dx = a.x-b.x, dy = a.y-b.y
    const d = Math.hypot(dx,dy) || 1, k = (d-rest)*.105/d
    a.vx -= dx*k
    a.vy -= dy*k
    b.vx += dx*k
    b.vy += dy*k
  }
  for (const node of points) {
    if (node === fixed) continue
    node.vx *= .66
    node.vy *= .66
    node.x += clamp(node.vx,-24,24)*amount
    node.y += clamp(node.vy,-24,24)*amount
  }
}

function arrange() {
  if (!nodes.size) return
  const points = [...nodes.values()]
  for (let i=130;i>0;i--) step(Math.min(1,i/32))
  const xs = points.map(n=>n.x), ys = points.map(n=>n.y)
  const cx = (Math.min(...xs)+Math.max(...xs))/2, cy = (Math.min(...ys)+Math.max(...ys))/2
  spanX = Math.max(270,(Math.max(...xs)-Math.min(...xs))/1.86)
  spanY = Math.max(190,(Math.max(...ys)-Math.min(...ys))/1.83)
  points.forEach((node,i) => {
    node.x -= cx
    node.y -= cy
    if (previousLayout?.length === points.length) [node.x,node.y] = previousLayout[i]
    node.vx = node.vy = 0
  })
}

function size() {
  const w = canvas.clientWidth,h = canvas.clientHeight
  const compact = w < 530 || h < 460
  const dx = Math.max(65,w/2-(compact?38:70))*zoom
  const dy = Math.max(35,h/2-(compact?67:97))*zoom
  return {w,h,compact,dx,dy}
}

function draw() {
  const {w,h,compact,dx,dy} = size()
  const dense = nodes.size > 50
  const local = scope === 'local'
  const scale = clamp(Math.sqrt(zoom),.7,1.45)
  const visibility = Number($('#labels').value)/65*zoom
  const occupied = []
  for (const node of nodes.values()) {
    const {path,group,orb,ring} = node
    const note = notes.get(path)
    const x = w/2+panX+dx*node.x/(local?1:spanX)
    const y = h/2+panY+dy*node.y/(local?1:spanY)
    const radius = (4.8+Math.sqrt(Math.min(20,note.in.size))*3.9)*(compact?.78:1)*(dense?.73:1)*scale*Number($('#size').value)/100
    node.left = x
    node.top = y
    node.radius = radius
    group.classList.toggle('focal',path === selected)
    group.setAttribute('aria-pressed',path === selected)
    group.setAttribute('transform','translate('+x+','+y+')')
    group.setAttribute('tabindex',x<0 || x>w || y<0 || y>h ? -1 : 0)
    ring.setAttribute('r',radius+4)
    orb.setAttribute('r',radius)
    orb.setAttribute('fill',$('#folderColors').checked ? color(folder(path)) : note.neighbors.size ? '#62656e' : '#acafb8')
    occupied.push([x-radius-3,y-radius-3,x+radius+3,y+radius+3])
  }
  // Prefer important labels. Try both sides and then above and below each node.
  const order = [...nodes.values()].sort((a,b) => a.path===selected ? -1 : b.path===selected ? 1 : b.radius-a.radius)
  for (const {path,text,left:x,top:y,radius:r} of order) {
    const current = path === selected, note = notes.get(path)
    const prominent = note.neighbors.size > 3
    text.textContent = ''
    if (!current && visibility < (dense ? prominent?.48:1.4 : prominent?.32:.69)) continue
    if (x<0 || x>w || y<0 || y>h) continue
    const fs = (current ? compact?14:16 : compact?10.5:dense?12:13.5)*clamp(scale,.9,1.25)
    const name = note.label.length > 42 ? note.label.slice(0,39)+'…' : note.label
    measure.font = (current?'600':'500')+' '+fs+'px Inter, sans-serif'
    const half = measure.measureText(name).width/2+4, high = fs*.65
    const distance = r + (current ? 10 : 6)
    const center = clamp(x,half+2,w-half-2)
    for (const [left,top] of [[x+distance+half,y],[x-distance-half,y],[center,y+distance+high],[center,y-distance-high]]) {
      const box = [left-half,top-high,left+half,top+high]
      if (box[0]<2 || box[2]>w-2 || box[1]<40 || box[3]>h-42 ||
          occupied.some(([l,t,right,bottom]) => box[0]<right && box[2]>l && box[1]<bottom && box[3]>t)) continue
      occupied.push(box)
      text.setAttribute('font-size',fs)
      text.setAttribute('x',left-x)
      text.setAttribute('y',top-y+.35*fs)
      text.textContent = name
      break
    }
  }
  for (const {a,b,both,line} of edges) {
    const d = Math.hypot(a.left-b.left,a.top-b.top) || 1
    const nx = (b.left-a.left)/d, ny = (b.top-a.top)/d
    const from = a.radius+2, to = b.radius+2
    const curve = a===b ? `M${a.left-from} ${a.top} a${from} ${from} 0 1 1 ${from} -${from}` :
      `M${a.left+nx*from} ${a.top+ny*from} L${b.left-nx*to} ${b.top-ny*to}`
    line.setAttribute('d',curve)
    line.setAttribute('marker-end',$('#arrows').checked?'url(#arrow)':'none')
    line.setAttribute('marker-start',both && $('#arrows').checked?'url(#arrow)':'none')
    line.classList.toggle('related',selected === a.path || selected === b.path)
  }
  $('#scale').textContent = Math.round(zoom*100)+'%'
  $('#minus').disabled = zoom<=.5
  $('#plus').disabled = zoom>=5
  highlight()
}

function highlight(path,tooltip=false) {
  const active = nodes.get(path)
  canvas.classList.toggle('has-hover',!!active)
  for (const node of nodes.values()) {
    node.group.classList.toggle('lit',node===active || !!active && notes.get(path).neighbors.has(node.path))
    node.group.classList.toggle('hover',node===active)
  }
  for (const {a,b,line} of edges) line.classList.toggle('lit',a===active || b===active)
  const tip = $('#tip')
  tip.hidden = !active || !tooltip
  if (tip.hidden) return
  tip.textContent = path + ' · ' + label(notes.get(path).in.size,'backlink') + (partial?' so far':'')
  tip.style.top = Math.max(4,active.top-active.radius-tip.offsetHeight-11)+'px'
  tip.style.left = clamp(active.left-tip.offsetWidth/2,5,canvas.clientWidth-tip.offsetWidth-5)+'px'
}

function resetZoom() {
  panX = panY = 0
  zoom = 1
}

function position() {
  const x = canvas.clientWidth*zoom*.55, y = canvas.clientHeight*zoom*.55
  panX = clamp(panX,-x,x)
  panY = clamp(panY,-y,y)
  draw()
  publishPosition()
}

function scaleTo(z,x=0,y=0) {
  const next = clamp(z,.5,5)
  panX = x+(panX-x)*next/zoom
  panY = y+(panY-y)*next/zoom
  zoom = next
  position()
}

$('#fit').onclick = () => {resetZoom(); position()}
$('#plus').onclick = () => scaleTo(zoom*1.2)
$('#minus').onclick = () => scaleTo(zoom/1.2)
$('#scale').onclick = () => scaleTo(1)
for (const mode of ['local','all']) {
  $('#'+mode).onclick = () => {
    if (mode === scope) return
    scope = mode
    resetZoom()
    render()
  }
}

function showOptions(open) {
  options.hidden = !open
  $('#toggleOptions').setAttribute('aria-expanded',open)
}
$('#toggleOptions').onclick = () => {
  showOptions(options.hidden)
  if (!options.hidden) $('#defaults').focus()
}
options.oninput = () => {
  if (!$('#orphans').checked && selected && !notes.get(selected)?.neighbors.size && scope==='all') clearSelection()
  else render()
}
function restoreOptions(values) {
  for (const input of controls) {
    if (input.type === 'checkbox') input.checked = values[input.id] ?? input.defaultChecked
    else input.value = values[input.id] ?? input.defaultValue
  }
}
$('#defaults').onclick = () => {restoreOptions({}); render()}

function activate(path,event) {
  if ($('#direct').checked || (path === selected && event.key === 'Enter')) {
    if (!event.repeat) bindings?.get(path)?.(event)
  }
  else choose(path,event.type==='keydown'?'node':'')
}
canvas.onpointerover = event => {
  const path = event.target.closest('.node')?.dataset.id
  if (path && !drag && event.pointerType !== 'touch') highlight(path,true)
}
canvas.onpointerout = event => {
  if (!event.relatedTarget?.closest?.('.node')) highlight()
}
canvas.onfocusin = event => {
  if (event.target.matches(':focus-visible')) highlight(event.target.dataset.id,true)
}
canvas.onfocusout = () => highlight()
canvas.onwheel = event => {
  event.preventDefault()
  const box = canvas.getBoundingClientRect()
  scaleTo(zoom*Math.exp(-event.deltaY*.0019),event.clientX-box.x-box.width/2,event.clientY-box.y-box.height/2)
}

let ignoreClick = false
canvas.onpointerdown = event => {
  if (event.button !== 0 || drag) return
  cancelAnimationFrame(motion)
  ignoreClick = false
  const path = event.target.closest('.node')?.dataset.id
  const node = scope === 'all' ? nodes.get(path) : undefined
  drag = {x:event.clientX,y:event.clientY,px:panX,py:panY,pointer:event.pointerId,node,wx:node?.x,wy:node?.y}
}
function moveNode(node,x,y) {
  node.x = clamp(x,-spanX,spanX)
  node.y = clamp(y,-spanY,spanY)
  step(.9,node)
  draw()
}
canvas.onpointermove = event => {
  if (!drag || event.pointerId !== drag.pointer) return
  const x = event.clientX-drag.x, y = event.clientY-drag.y
  if (!ignoreClick && Math.hypot(x,y)<5) return
  ignoreClick = true
  canvas.setPointerCapture(event.pointerId)
  canvas.classList.add('drag')
  if (drag.node) {
    const {dx,dy} = size()
    moveNode(drag.node,drag.wx+x*spanX/dx,drag.wy+y*spanY/dy)
  } else {
    panX = drag.px+x
    panY = drag.py+y
    draw()
  }
}
function endDrag(event) {
  if (!drag || drag.pointer !== event.pointerId) return
  const {node} = drag
  drag = null
  canvas.classList.remove('drag')
  if (!ignoreClick) return
  position()
  if (!node || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  let left = 20
  function relax() {
    step(left/28,node)
    draw()
    if (--left>0) motion = requestAnimationFrame(relax)
    else publishPosition()
  }
  motion = requestAnimationFrame(relax)
}
window.addEventListener('pointerup',endDrag)
window.addEventListener('pointercancel',endDrag)
canvas.onclick = event => {
  if (ignoreClick) return
  const path = event.target.closest('.node')?.dataset.id
  if (path) activate(path,event)
  else clearSelection()
}
canvas.onkeydown = event => {
  const path = event.target.dataset.id
  if (path && ['Enter',' '].includes(event.key)) {
    event.preventDefault()
    activate(path,event)
  }
  if (event.altKey || event.ctrlKey || event.metaKey || !event.key.startsWith('Arrow')) return
  event.preventDefault()
  const x = event.key==='ArrowRight' ? 32 : event.key==='ArrowLeft' ? -32 : 0
  const y = event.key==='ArrowDown' ? 32 : event.key==='ArrowUp' ? -32 : 0
  if (event.shiftKey && path && scope==='all') {
    const node = nodes.get(path), {dx,dy} = size()
    moveNode(node,node.x+x*spanX/dx,node.y+y*spanY/dy)
  } else {
    panX -= x
    panY -= y
  }
  position()
}

// Lazy list expansion keeps typing responsive even for thousands of matches.
let matches = [], activeIndex = 0
function closeSearch() {
  results.hidden = true
  results.replaceChildren()
  matches = []
  query.setAttribute('aria-expanded',false)
  query.removeAttribute('aria-activedescendant')
  query.value = ''
  $('#clear').hidden = true
}
function moreResults() {
  const offset = results.childElementCount
  for (const path of matches.slice(offset,offset+80)) {
    const row = element('div','',Space.ui.icon('note'),
      element('span','result-copy',element('b','',title(path)),element('small','',path)))
    row.id = 'option'+results.childElementCount
    row.dataset.id = path
    row.setAttribute('role','option')
    row.setAttribute('aria-selected',false)
    results.append(row)
  }
}
function point(index) {
  if (!matches.length) return
  results.children[activeIndex]?.setAttribute('aria-selected',false)
  activeIndex = clamp(index,0,matches.length-1)
  if (!results.children[activeIndex]) moreResults()
  const row = results.children[activeIndex]
  query.setAttribute('aria-activedescendant',row.id)
  row.setAttribute('aria-selected',true)
  row.scrollIntoView({block:'nearest'})
}
function search() {
  showOptions(false)
  const term = query.value.toLowerCase().trim()
  matches = [...notes.keys()].filter(path => path.toLowerCase().includes(term))
  const rank = path => Number(title(path).toLowerCase().startsWith(term))
  if (term) matches.sort((a,b) => rank(b)-rank(a))
  $('#clear').hidden = !query.value
  query.setAttribute('aria-expanded',true)
  query.removeAttribute('aria-activedescendant')
  results.hidden = false
  results.replaceChildren()
  moreResults()
  if (!matches.length) results.append(element('p','no-result',startup === 'paths' ? 'Loading notes…' : 'No notes match this name or path.'))
  point(0)
}
query.oninput = search
query.onclick = search
query.onkeydown = event => {
  if (event.key === 'Escape') {
    if (results.hidden) clearSelection()
    closeSearch()
    query.blur()
  }
  if (event.key === 'Tab') closeSearch()
  if (event.key === 'Enter' && !event.repeat) {
    if (matches.length && !results.hidden) choose(matches[activeIndex],'query')
    else if (selected && results.hidden) bindings?.get(selected)?.(event)
  }
  if (['ArrowDown','ArrowUp'].includes(event.key)) {
    event.preventDefault()
    if (results.hidden) search()
    else point(activeIndex+(event.key==='ArrowDown'?1:-1))
  }
}
$('#clear').onclick = () => {query.value = ''; query.focus(); search()}
results.onscroll = () => {
  if (results.scrollHeight-results.scrollTop-results.clientHeight<140) moreResults()
}
results.onclick = event => {
  const path = event.target.closest('[role=option]')?.dataset.id
  if (path) choose(path,'query')
}
function dismiss(event) {
  if (!event.target.closest('#finder')) closeSearch()
  if (!event.target.closest('#options,#toggleOptions')) showOptions(false)
}
document.addEventListener('pointerdown',dismiss)
document.addEventListener('focusin',dismiss)
document.addEventListener('keydown',event => {
  if (event.ctrlKey || event.metaKey || event.target === query) return
  if (event.key === 'Escape') {
    if (options.hidden) clearSelection()
    else {showOptions(false); $('#toggleOptions').focus()}
  }
  if (event.key === '/') {
    event.preventDefault()
    query.focus()
    search()
  }
  if (event.target.matches('input')) return
  if (['+','='].includes(event.key)) scaleTo(zoom*1.2)
  if (event.key === '-') scaleTo(zoom/1.2)
  if (event.key === '0') {resetZoom(); position()}
})

restoreOptions(settings)
panel.hidden = settings.panel !== true
$('#togglePanel').setAttribute('aria-expanded',!panel.hidden)
$('#error button').onclick = refresh
new ResizeObserver(() => {
  query.placeholder = canvas.clientWidth < 530 ? 'Find a note' : 'Find a note or path'
  draw()
}).observe(canvas)
Space.subscribe(refresh)
refresh()
