import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { connectFrame } from './bridge.ts'
import { type Page, type SpaceWindow, catalogID, notePath, pageTitle, viewPath } from './window.ts'
import type { Source } from '../shared/views.ts'
import './custom.css'

type Props = {app:SpaceWindow,page:Page}

function Recovery({page,app,message}:Props & {message:string}) {
  const [text,update] = useState('')
  const id = catalogID(page)
  const path = id ? '.space/views/' + id + '/view.md' : page.path
  useEffect(() => {
    update('')
    let valid = true
    void app.link.call<{text:string}>('read',{path})
      .then(result => {if (valid) update(result.text)}).catch(() => {})
    return () => {valid = false}
  },[path,page.viewRevision,page.catalogRevision])
  let source = page.custom?.settings.source
  const options = text.match(/^- Settings: ([^\r\n]+)$/m)?.[1]
  if (options) {
    try { source = JSON.parse(options)?.source }
    catch { /* The malformed settings remain available for inspection below. */ }
  }
  return <div className="view-error scroll">
    <p role="alert">{message}</p>
    {page.custom && (page.custom.source || page.custom.installationError ?
      <p>Check the Space installation and reopen the view.</p> :
      <p>Check .space/views/{page.custom.implementation}/ and restore the files from Git or undo the change in history.</p>)}
    {typeof source === 'string' && notePath(source) &&
      <button className="action" onClick={() => app.run(() => app.open(source))}>Open {source}</button>}
    <p>To review changes, open Search Space and choose Change history.</p>
    {(text || page.custom) && <><h3>View settings</h3><pre>{text || JSON.stringify(page.custom?.settings,null,2)}</pre></>}
  </div>
}

function Instance({app,page,version,editing,retired}:Props & {
  version:string, editing:(active:boolean)=>void, retired:boolean
}) {
  const holder = useRef<HTMLDivElement>(null)
  const session = useRef<ReturnType<typeof connectFrame>>(undefined)
  const [error,fail] = useState('')
  const view = page.custom!
  useLayoutEffect(() => {
    editing(false)
    const instance = crypto.randomUUID()
    const frame = document.createElement('iframe')
    frame.title = pageTitle(page)
    page.instance = instance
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
      session.current = connectFrame(frame,{api,html,css,js},page.live!,{
        current, failed, editing, initialScroll:page.scroll, scroll(y) {page.scroll = y},
        snapshot:() => ({tree:app.data.tree,index:app.link.indexVersion,connected:app.link.connected}),
        context() {
          const definition = page.custom!
          frame.title = pageTitle(page)
          return {
            name:frame.title,viewName:definition.viewName ?? definition.name,
            saved:viewPath(page.path),builtIn:!!definition.source,opened:page.opened ?? null
          }
        },
        shortcut(command) {
          if (app.overlay || app.busy || document.querySelector('dialog[open]')) return
          if (command === 'search') return app.showSearch()
          const delta = command === 'back' ? -1 : 1
          if (app.tab?.stack[app.tab.index + delta]) app.run(() => app.go(delta))
        },
        publish(state) {page.live = state; app.changed()},
        query:(action,args) => app.link.call(action,args),
        perform({action,args},alive,newTab) {
          return new Promise((resolve,reject) => {
            app.run(async () => {
              try {
                const guard = () => {
                  if (!alive() || !app.link.connected) throw Error('View is no longer available.')
                }
                guard()
                if (action === 'open') {
                  await app.navigate({...args,newTab},guard)
                  page.opened = {path:args.path,selection:args.selection}
                  return resolve(true)
                }
                if (action === 'openDefault') {
                  await app.openView(view.implementation,false,guard)
                  return resolve(true)
                }
                if (action === 'restoreSettings') {
                  await app.resetViewSettings(guard)
                  return resolve(true)
                }
                if (action === 'retryIndex') {
                  await app.link.call('retryIndex')
                  return resolve(true)
                }
                const result = await app.mutate(action,args,undefined,alive)
                if (!result) throw Error('Cancelled')
                resolve(result)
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
  useLayoutEffect(() => {if (retired) session.current?.close()},[retired])
  useEffect(() => {session.current?.refresh()},[app.data,app.link.indexVersion,app.link.connected])
  if (error) return <Recovery app={app} page={page} message={error}/>
  return <div className="view-host" ref={holder}/>
}

export function CustomPane({app,page}:Props) {
  const [draft,setDraft] = useState<{version:string,move?:string}>()
  if (page.viewError || !page.custom) return <Recovery app={app} page={page} message={page.viewError ?? 'Invalid settings'}/>
  const root = '.space/views/' + page.custom.implementation + '/'
  const version = JSON.stringify([root,page.movedSource,page.viewRevision,page.custom.source ? 'bundled' :
    app.data.tree.filter(f => f.path.startsWith(root)).map(f => [f.path,f.rev])])
  // A move repairs the settings and revokes the old instance in SpaceWindow.
  // Keep the disconnected document visible until the user can copy the draft.
  const move = page.movedSource
  const retired = !!draft && draft.move !== move
  const active = retired ? draft.version : version
  return <>
    {retired && <div role="alert" className="banner">
      A source moved. This view is disconnected. Copy your edits before reloading.{' '}
      <button onClick={() => setDraft(undefined)}>Reload view</button>
    </div>}
    <Instance app={app} page={page} key={active} version={active} retired={retired}
      editing={open => setDraft(open ? {version:active,move} : undefined)}/>
  </>
}
