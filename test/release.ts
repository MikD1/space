import { once } from 'node:events'
import { createServer,connect,type Server,type Socket } from 'node:net'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { dirname,join } from 'node:path'
import { tmpdir } from 'node:os'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { chromium,type Browser,type BrowserContextOptions,type BrowserContext } from 'playwright'
import { start } from '../server/http.ts'
import type { Driver } from '../server/driver.ts'
import { fixture } from './fixture.ts'

// Preserve the original Host and Origin for both HTTP and WebSocket traffic.
// In the VM-only suite Chromium maps the destination onto a separate TCP relay.
// An explicitly supplied host browser uses the VM's actual port forward.
export async function releaseTest(t:TestContext,files:Record<string,string|Buffer>,driver:Driver=fixture(),
  options:BrowserContextOptions={},fixedTime?:Date) {
  const local = mkdtempSync(join(tmpdir(),'space-release-'))
  let root = local
  let service:Awaited<ReturnType<typeof start>>
  let browser:Browser|undefined, relay:Server|undefined
  const sockets = new Set<Socket>()
  const errors:string[] = []
  const hostBrowser = process.env.SPACE_HOST_CDP
  const contexts = new Set<BrowserContext>()
  let http = false, websocket = false
  function put(path:string,data:string|Buffer) {
    mkdirSync(dirname(join(root,path)),{recursive:true})
    writeFileSync(join(root,path),data)
  }
  async function stop() {
    for (const context of contexts) await context.close()
    await browser?.close()
    browser = undefined
    for (const socket of sockets) socket.destroy()
    if (relay) {
      const closed = once(relay,'close')
      relay.close()
      await closed
      relay = undefined
    }
    await service?.close()
  }
  t.after(async () => {
    await stop()
    rmSync(local,{recursive:true,force:true})
    assert.deepEqual(errors,[])
    if (!hostBrowser) assert.ok(http && websocket,'Expected both HTTP and WebSocket traffic through the TCP relay')
  })
  async function open() {
    const page = await browser!.newPage(options)
    const context = page.context()
    contexts.add(context)
    context.on('close',()=>contexts.delete(context))
    if (fixedTime) await page.clock.setFixedTime(fixedTime)
    page.setDefaultTimeout(12000)
    page.on('pageerror',error => errors.push(error.message))
    const {url} = service
    await page.route('**/*',route => {
      const target = new URL(route.request().url())
      if (target.origin === url || ['data:','blob:'].includes(target.protocol)) return route.continue()
      errors.push('External resource '+target.origin)
      return route.abort()
    })
    const ready = page.waitForResponse(response => response.url() === url+'/api' && response.ok()
      && response.request().postDataJSON().action === 'snapshot')
    await Promise.all([page.goto(url),ready])
    await page.getByRole('button',{name:'Search Space',exact:true}).waitFor()
    return page
  }
  async function restart(next=driver,folder=root) {
    await stop()
    root = folder
    driver = next
    service = await start(root,hostBrowser ? 14317 : 0,driver)
    if (hostBrowser) {
      if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(hostBrowser)) throw Error('Use a localhost CDP tunnel.')
      browser = await chromium.connectOverCDP(hostBrowser)
    } else {
      const port = Number(new URL(service.url).port)
      relay = createServer(client => {
        client.once('data',data => {
          if (data.toString('ascii',0,12) === 'GET /events?') websocket = true
          if (data.toString('ascii',0,6) === 'GET / ') http = true
        })
        const upstream = connect(port,'127.0.0.1')
        for (const [a,b] of [[client,upstream],[upstream,client]]) {
          sockets.add(a)
          a.on('error',()=>b.destroy())
          a.on('close',()=>{sockets.delete(a); b.destroy()})
          a.pipe(b)
        }
      })
      relay.listen(0,'127.0.0.1')
      await once(relay,'listening')
      const address = relay.address()
      assert.ok(address && typeof address === 'object')
      browser = await chromium.launch({args:['--host-resolver-rules=MAP 127.0.0.1:'+port+' 127.0.0.1:'+address.port]})
    }
    return open()
  }
  for (const [path,body] of Object.entries(files)) put(path,body)
  return {page:await restart(), open, restart, stop, put, read:(path:string)=>readFileSync(join(root,path),'utf8'),
    get root(){return root}, get service(){return service}}
}
