import { useLayoutEffect, useRef, useState } from 'react'
import { Bookmark, SquareCheckBig, X } from 'lucide-react'
import { defaults } from '../shared/tasks.ts'
import { implementation, settings } from '../shared/views.ts'
import { join, parent, regular, viewPath, type Page, type SpaceWindow } from './window.ts'
import './view-form.css'

type Props = {app:SpaceWindow, page:Page}

async function create(app:SpaceWindow,path:string,fields:FormData) {
  const field = (key:string) => String(fields.get(key) ?? '')
  const id = field('implementation').trim()
  if (/^(tasks|history)$/i.test(id)) throw Error('That implementation ID is reserved by Space.')
  if (!implementation.safeParse(id).success)
    throw Error('Use an ID of up to 80 letters, numbers, underscores or hyphens, starting with a letter or number.')
  const views = await app.link.call<{implementation:string}[]>('views')
  if (views.some(view => view.implementation.toLowerCase() === id.toLowerCase()))
    throw Error('That implementation ID is already in use.')
  let initial
  try { initial = settings.parse(JSON.parse(field('settings'))) }
  catch { throw Error('Enter settings as a JSON object.') }
  const source = {api:1,html:field('html'),css:field('css'),js:field('js')}
  await app.save()
  await app.mutate('saveCustom',{path,implementation:id,settings:initial,source})
  await app.open(path, app.choosingView?.newTab)
}

function ViewForm({app,page,close}: {app:SpaceWindow, page?:Page, close:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null)
  const nameField = useRef<HTMLInputElement>(null)
  const [error,setError] = useState('')
  const label = page ? 'Save view' : 'New view'
  const filters = page && !page.custom ? page.settings?.filters ?? defaults : undefined
  const suggested = page?.custom && !viewPath(page.path) ?
    page.custom.implementation === 'overview' ? '@1. Open' : page.custom.name : ''
  useLayoutEffect(() => {
    ref.current!.showModal()
    nameField.current!.focus()
  }, [])
  return <dialog ref={ref} className="save-view" aria-label={label} aria-describedby="save-hint" onClose={close}>
    <form onSubmit={e => {
      e.preventDefault()
      const fields = new FormData(e.currentTarget)
      const name = String(fields.get('name')).trim().replace(/(\.view)?\.md$/i,'')
      if (!name || /^[.]|[\\/:*?"<>|]/.test(name)) {setError('Choose a valid name.'); return}
      const path = join(String(fields.get('folder')), name + '.view.md')
      app.run(async () => {
        try {
          if (!page) await create(app,path,fields)
          else if (page.custom) await app.saveVariant(page,path)
          else {
            await app.mutate('saveView',{path,filters})
            await app.open(path)
          }
          close()
        } catch (e) { setError(String(e)) }
      })
    }}>
      <header>
        <h2>{label}</h2>
        <button type="button" className="square" title="Close" aria-label="Close" onClick={close}><X/></button>
      </header>
      <p id="save-hint">{filters ? 'The view will show the latest tasks that match these filters.' :
        page ? 'Create a file with the current view settings.' : 'Space adds your view to Views and saves a file in the selected folder.'}</p>
      {filters && <div className="view-summary">
        <SquareCheckBig/>{filters.folder || 'Entire workspace'} · {filters.status} · {filters.date} · Group by {filters.group.toLowerCase()}
      </div>}
      <label>Name<input ref={nameField} name="name" required autoComplete="off" placeholder="View name" defaultValue={suggested}/></label>
      <label>Folder<select name="folder" defaultValue={page ? parent(page.path) : ''}>
        <option value="">Workspace root</option>
        {app.data.tree.filter(f => f.dir && regular(f)).map(f => <option key={f.path}>{f.path}</option>)}
      </select></label>
      {!page && <>
        <label>Implementation ID<input name="implementation" required placeholder="reading-list"/></label>
        <label>Settings (JSON)<textarea name="settings" defaultValue="{}" spellCheck={false}/></label>
        {['HTML','CSS','JS'].map(name =>
          <label key={name}>{name}<textarea name={name.toLowerCase()} spellCheck={false}/></label>)}
      </>}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" disabled={app.busy || !app.link.connected}>{filters ? 'Save' : label}</button>
      </footer>
    </form>
  </dialog>
}

export function NewView({app}: {app:SpaceWindow}) {
  return <ViewForm app={app} close={() => {
    app.choosingView = undefined
    app.changed()
  }}/>
}

export function ViewSaveAction({app,page}: Props) {
  const [save,setSave] = useState(false)
  return <>
    <button className="view-save" aria-label="Save view" title="Save view" onClick={() => setSave(true)}>
      <Bookmark/><span>Save view</span>
    </button>
    {save && <ViewForm app={app} page={page} close={() => setSave(false)}/>}
  </>
}
