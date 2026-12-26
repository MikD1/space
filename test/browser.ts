import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { chromium, type BrowserContextOptions, type Page } from 'playwright'
import type { Driver } from '../server/driver.ts'
import { start } from '../server/http.ts'

export async function openChangeHistory(page:Page) {
  await page.getByRole('button',{name:'Search Space',exact:true}).click()
  const search = page.getByRole('dialog',{name:'Search Space'})
  await search.getByRole('button',{name:'Commands'}).click()
  await search.getByRole('option',{name:'Change history',exact:true}).click()
}

export async function windowTest(t:TestContext, files:Record<string,string|Buffer>, options:BrowserContextOptions = {},
  driver?:Driver, download?:Parameters<typeof start>[3]) {
  const root = mkdtempSync(join(tmpdir(),'space-window-'))
  const put = (path:string, value:string|Buffer) => {
    mkdirSync(dirname(join(root,path)),{recursive:true})
    writeFileSync(join(root,path),value)
  }
  for (const [path, value] of Object.entries(files)) put(path,value)
  const service = await start(root,0,driver,download)
  const browser = await chromium.launch()
  const services = [service]
  t.after(async () => {
    await browser.close()
    for (const app of services) await app.close()
    rmSync(root,{recursive:true,force:true})
  })
  const restart = async (next = driver) => {
    await services.at(-1)!.close()
    const app = await start(root,0,next,download)
    services.push(app)
    return app
  }
  const page = await browser.newPage(options)
  page.setDefaultTimeout(7500)
  const errors:string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*',route => {
    const url = new URL(route.request().url())
    if (url.origin === service.url || ['blob:','data:'].includes(url.protocol)) return route.continue()
    errors.push('Remote resource ' + url.origin)
    return route.abort()
  })
  t.after(() => assert.deepEqual(errors,[]))
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  const tab = (name:string) => page.getByRole('tab',{name,exact:true})
  const file = (name:string) => page.getByRole('complementary',{name:'Files'}).getByRole('button',{name,exact:true})
  await page.goto(service.url)
  return {root,put,restart,read:(path:string) => readFileSync(join(root,path),'utf8'),service,page,browser,button,tab,file}
}
