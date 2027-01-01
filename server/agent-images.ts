import { createHash, randomUUID } from 'node:crypto'
import { closeSync, createReadStream, createWriteStream, renameSync, rmSync } from 'node:fs'
import { extname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import { incoming } from '../shared/incoming.ts'
import { inputRevision, openInput, recheckInput } from './input-file.ts'
import type { Turn } from './driver.ts'
import type { Result } from '../shared/api.ts'

export const imageArgs = z.strictObject({
  path:z.string().min(1).max(4096).describe('Workspace-relative path or /scratch/... selected in this attempt.'),
  rev:z.string().regex(/^[a-f0-9]{64}$/).describe('Revision from stat or files with inventory=true. For /scratch you can also use sha256sum.')
})

// Reject incomplete containers without running an image decoder in the service.
export function imageType(data:Buffer) {
  if (data.length < 24) throw Error()
  const header = data.toString('latin1',0,16)
  if (header === '\x89PNG\r\n\x1a\n\0\0\0\rIHDR' &&
      data.readUInt32BE(16) && data.readUInt32BE(20) && data.includes('IDAT',33) &&
      data.toString('latin1',data.length-8) === 'IEND\xaeB\x60\x82') return 'png'
  if (/^GIF8[79]a/.test(header) && data.readUInt16LE(6) && data.readUInt16LE(8) &&
      data.indexOf(0x2c,13) >= 0 && data.at(-1) === 0x3b) return 'gif'
  if (header.startsWith('\xff\xd8\xff') && data.includes(Buffer.from([0xff,0xda])) &&
      data.readUInt16BE(data.length-2) === 0xffd9) return 'jpg'
  if (header.startsWith('RIFF') && data.readUInt32LE(4) === data.length-8 &&
      /^WEBPVP8[ LX]$/.test(header.slice(8))) return 'webp'
  throw Error()
}

// Check generated images before passing their bytes to create.
function generatedRaster(value:unknown) {
  const maxBytes = 20 * 1024 * 1024
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes/3)*4) throw Error()
  const data = Buffer.from(value,'base64')
  if (data.length > maxBytes || data.toString('base64') !== value) throw Error()
  return {data,ext:imageType(data),hash:createHash('sha256').update(data).digest('hex')}
}

// Keep partial files outside both mounts. Only an immutable copy, checked
// against the selected revision, crosses into the networked CLI's sandbox.
export function imageCopies(dir:string,attempt:AbortSignal) {
  return async (turn:Turn, input:unknown) => {
    const args = imageArgs.parse(input)
    const scratch = args.path.startsWith('/scratch/')
    const root = scratch ? join(dir,'scratch') : turn.root
    const path = scratch ? args.path.slice('/scratch/'.length) : args.path
    const temporary = join(dir,randomUUID())
    const signal = AbortSignal.any([attempt,turn.signal])
    const changed = 'Input changed. Check the latest revision or run sha256sum again for a scratch file.'
    try {
      signal.throwIfAborted()
      const {fd,stat} = openInput(root,path)
      const metadata = !scratch && incoming(path)
      if (metadata && inputRevision(stat) !== args.rev) {
        closeSync(fd)
        throw Error(changed)
      }
      const hash = createHash('sha256')
      const source = createReadStream('',{fd,end:Math.max(0,Number(stat.size)-1)})
      source.on('data',part => hash.update(part))
      await pipeline(source,createWriteStream(temporary,{flags:'wx',mode:0o600}),{signal})
      signal.throwIfAborted()
      const digest = hash.digest('hex')
      if (BigInt(source.bytesRead) !== stat.size || !metadata && digest !== args.rev) throw Error(changed)
      recheckInput(root,path,stat)
      // Preserve a simple extension as a decoder hint. The CLI decides
      // which formats it can display, independently of browser previews.
      const suffix = extname(path)
      const name = digest + (/^\.[a-z0-9]{1,32}$/i.test(suffix) ? suffix : '')
      renameSync(temporary,join(dir,'images',name))
      return {path:'/space/images/'+name}
    } catch (error) {
      if (signal.aborted) throw error
      const code = error instanceof Error && 'code' in error ? error.code : undefined
      const message = error instanceof Error && error.message.startsWith('Input changed') ? changed :
        code === 'ENOSPC' || code === 'EDQUOT' ? 'Not enough temporary disk space. Try a smaller script preview.' :
        'Cannot prepare image. Check the current file, permissions, disk space and attempt. Links are unavailable.'
      throw Object.assign(Error(message),{name:'SpaceFeedback'})
    } finally { rmSync(temporary,{force:true}) }
  }
}

// A CLI path is private to the temporary runtime. Accept only inline image bytes.
export async function publishImage(turn:Turn, value:unknown) {
  try {
    const {hash,ext} = generatedRaster(value)
    const path = 'Generated-'+hash.slice(0,16)+'.'+ext
    const result = await turn.call({action:'create',args:{path,from:{base64:value}},op:'image-'+hash}) as Result
    if ('change' in result && result.change.state === 'Applied' && result.change.paths.includes(path))
      return '\n\n![Generated image]('+path+')\n\n'
  } catch { /* Do not forward private paths, image data or diagnostics. */ }
  return '\n\nSpace could not save the generated image. Check the image format, size and workspace history.\n\n'
}
