import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Save } from 'lucide-react'
import { connectFrame } from './bridge.ts'
import { type Page, type SpaceWindow, pageTitle, parent, join, notePath, regular } from './window.ts'
import { customView, type Source } from '../shared/views.ts'
import './custom.css'

type Props = {app:SpaceWindow,page:Page}

function Form({label,close,submit,children,app}: {
  label:string, close:()=>void, submit:(values:FormData)=>Promise<void>, children:ReactNode, app:SpaceWindow
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {ref.current!.showModal()},[])
  return <dialog className="view-form" ref={ref} aria-label={label} onClose={close}>
    <h2>{label}</h2>
    <form onSubmit={e => {
      e.preventDefault()
      const values = new FormData(e.currentTarget)
      app.run(async () => {await submit(values); close()})
    }}>
      {children}
      {app.error && <p role="alert">{app.error}</p>}
      <footer><button type="button" onClick={close}>Cancel</button>
        <button className="action" disabled={app.busy || !app.link.connected}>{label}</button></footer>
    </form>
  </dialog>
}

export function ChooseCustom({app}:{app:SpaceWindow}) {
  const [create,change] = useState(false)
  const {newTab} = app.choosingView!
  return <Form app={app} label="Open custom view" close={() => {
    app.choosingView = undefined
    app.changed()
  }} submit={async values => {
    const field = (key:string) => String(values.get(key) ?? '')
    const implementation = field('implementation')
    const view = customView.safeParse({
      name:implementation, implementation, settings:JSON.parse(field('settings')),
      source:create ? {api:1,html:field('html'),css:field('css'),js:field('js')} : undefined
    })
    if (!view.success) throw Error('Check the ID and settings. Use letters, numbers, underscores or hyphens for the ID.')
    await app.openTemporary(view.data,newTab)
  }}>
    <label>Implementation ID<input name="implementation" required placeholder="bookshelf"/></label>
    <label>Settings (JSON)<textarea name="settings" defaultValue="{}"/></label>
    <label><input type="checkbox" checked={create} onChange={e => change(e.currentTarget.checked)}/> Provide temporary code</label>
    {create ? ['HTML','CSS','JS'].map(name =>
      <label key={name}>{name}<textarea name={name.toLowerCase()} spellCheck={false}/></label>) :
      <p>Read the implementation from .space/views/ in this workspace.</p>}
  </Form>
}

function Recovery({page,app,message}:Props & {message:string}) {
  const [text,update] = useState('')
  useEffect(() => {
    if (page.path === ':temporary') return
    let valid = true
    void app.link.call<{text:string}>('read',{path:page.path})
      .then(result => {if (valid) update(result.text)}).catch(() => {})
    return () => {valid = false}
  },[page.path,page.viewRevision])
  const source = page.custom?.settings.source ?? text.match(/^- Source: (.+)$/m)?.[1]
  return <div className="view-error scroll">
    <h2>{pageTitle(page)}</h2>
    <p role="alert">{message}</p>
    {page.custom && <p>Check .space/views/{page.custom.implementation}/ and restore the files from Git or undo the change in history.</p>}
    {typeof source === 'string' && notePath(source) &&
      <button className="action" onClick={() => app.run(() => app.open(source))}>Open {source}</button>}
    <button onClick={() => app.run(() => app.open(':history'))}>Change history</button>
    <h3>View settings</h3><pre>{text || JSON.stringify(page.custom?.settings,null,2)}</pre>
  </div>
}

function Instance({app,page,version}:Props & {version:string}) {
  const holder = useRef<HTMLDivElement>(null)
  const session = useRef<ReturnType<typeof connectFrame>>(undefined)
  const [error,fail] = useState('')
  const view = page.custom!
  useLayoutEffect(() => {
    const instance = crypto.randomUUID()
    const frame = document.createElement('iframe')
    frame.title = 'Custom view'
    page.instance = instance
    page.runningVersion = version
    page.live = {...(page.live ?? {settings:view.settings,selection:null,filters:null}),actions:[]}
    const current = () => page.instance === instance && app.page === page && !page.viewError
    const revoke = () => {
      session.current?.close()
      session.current = undefined
      frame.remove()
      if (page.instance === instance) {
        page.instance = undefined
        app.changed()
      }
    }
    const failed = (message:string) => {
      if (!current()) return
      fail(message)
      revoke()
    }
    async function start() {
      const {api,html,css,js} = view.source ?? await app.link.call<Source>('loadSource',{implementation:view.implementation})
      if (!current()) return
      if (api !== 1) throw Error('Unsupported Space API version. Expected 1.')
      page.lastSource = {api,html,css,js}
      session.current = connectFrame(frame,page.lastSource,page.live!,{
        current, failed, initialScroll:page.scroll, scroll(y) {page.scroll = y},
        publish(state) {page.live = state; app.changed()},
        query:(action,args) => app.link.call(action,args),
        perform(action,args,alive,newTab) {
          return new Promise((resolve,reject) => {
            app.run(async () => {
              try {
                if (!alive() || !app.link.connected) throw Error('View is no longer available.')
                if (action === 'open') {
                  await app.open(args.path,newTab,'selection' in args ? args.selection : undefined)
                  return resolve(true)
                }
                const row = await app.mutate(action,args,undefined,alive)
                if (!row) throw Error('Cancelled')
                resolve(row)
              } catch (e) {reject(e)}
            })
          })
        }
      })
      holder.current!.append(frame)
    }
    void start().catch(e => failed(e.message))
    return revoke
  },[version])
  useEffect(() => {session.current?.refresh()},[app.data,app.link.indexVersion,app.link.connected])
  if (error) return <Recovery app={app} page={page} message={error}/>
  return <div className="view-host" ref={holder}/>
}

export function CustomPane({app,page}:Props) {
  const [saving,setSaving] = useState(false)
  if (page.viewError || !page.custom) return <Recovery app={app} page={page} message={page.viewError ?? 'Invalid settings'}/>
  const temporary = page.path === ':temporary'
  const root = '.space/views/' + page.custom.implementation + '/'
  const version = temporary && page.custom.source && page.runningVersion || JSON.stringify([root,page.movedSource,page.viewRevision, page.custom.source ? 'inline' :
    app.data.tree.filter(f => f.path.startsWith(root)).map(f => [f.path,f.rev])])
  return <>
    <div className="view-bar">
      <span className="ellipsis">{temporary ? 'Temporary' : page.custom.name}</span>
      <button className="action" disabled={app.busy || !app.link.connected} onClick={() => setSaving(true)}><Save/>Save view</button>
    </div>
    <Instance app={app} page={page} key={version} version={version}/>
    {saving && <Form app={app} label="Save view" close={() => setSaving(false)} submit={async values => {
      const name = String(values.get('name')).trim().replace(/(\.view)?\.md$/i,'')
      if (!name || name.includes('/')) throw Error('Choose a name without slashes.')
      await app.saveVariant(page,join(String(values.get('folder')),name+'.view.md'))
    }}>
      <label>Name<input name="name" required defaultValue={temporary ? page.custom.name : ''}/></label>
      <label>Folder<select name="folder" defaultValue={parent(page.path)}>
        <option value="">Workspace</option>
        {app.data.tree.filter(f => f.dir && regular(f)).map(f => <option key={f.path}>{f.path}</option>)}
      </select></label>
    </Form>}
  </>
}
