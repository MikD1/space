import { useLayoutEffect, useRef, useState } from 'react'
import { Bookmark, X } from 'lucide-react'
import { incoming } from '../shared/incoming.ts'
import { join, parent, regular, viewPath, type Page, type SpaceWindow } from './window.ts'
import './view-form.css'

type Props = {app:SpaceWindow, page:Page}

function ViewForm({app,page,close}: Props & {close:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null)
  const nameField = useRef<HTMLInputElement>(null)
  const [error,setError] = useState('')
  const label = 'Save view'
  const suggested = page.custom && !viewPath(page.path) ? page.custom.name : ''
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
          await app.saveVariant(page,path)
          close()
        } catch (e) { setError(String(e)) }
      })
    }}>
      <header>
        <h2>{label}</h2>
        <button type="button" className="square" title="Close" aria-label="Close" onClick={close}><X/></button>
      </header>
      <p id="save-hint">Create a file with the current view settings.</p>
      <label>Name<input ref={nameField} name="name" required autoComplete="off" placeholder="View name" defaultValue={suggested}/></label>
      <label>Folder<select name="folder" defaultValue={parent(page.path)}>
        <option value="">Workspace root</option>
        {app.data.tree.filter(f => f.dir && regular(f) && !incoming(f.path)).map(f => <option key={f.path}>{f.path}</option>)}
      </select></label>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" disabled={app.busy || !app.link.connected}>{label}</button>
      </footer>
    </form>
  </dialog>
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
