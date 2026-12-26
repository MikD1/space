import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { Turn } from './driver.ts'
import type { Result } from '../shared/api.ts'

export const imageArgs = z.strictObject({
  path:z.string().min(1).max(4096),
  base:z.string().regex(/^[a-f0-9]{64}$/).describe('Current file revision from snapshot or enumerate.')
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

function raster(value:unknown) {
  const maxBytes = 20 * 1024 * 1024
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes/3)*4) throw Error()
  const data = Buffer.from(value,'base64')
  if (data.length > maxBytes || data.toString('base64') !== value) throw Error()
  return {data,ext:imageType(data),hash:createHash('sha256').update(data).digest('hex')}
}

// Expose only checked copies to the CLI. No user-provided path becomes a bind or filename.
export function imageCopies(dir:string) {
  const copies = new Set<string>()
  let bytes = 0
  return async (turn:Turn, input:unknown) => {
    const args = imageArgs.parse(input)
    const file = await turn.call({action:'resource',args}) as {base64:string}
    if (turn.signal.aborted) throw Error()
    try {
      const {data,hash,ext} = raster(file.base64)
      if (hash !== args.base) throw Error()
      const name = hash+'.'+ext
      if (!copies.has(name)) {
        if (bytes+data.length > 64*1024*1024) throw Error()
        writeFileSync(join(dir,'images',name),data,{flag:'wx',mode:0o600})
        copies.add(name)
        bytes += data.length
      }
      return {path:'/space/images/'+name}
    } catch {
      throw Object.assign(Error('Check the revision and use PNG, JPEG, GIF or WebP up to 20 MiB per file and 64 MiB per attempt.'),{name:'SpaceFeedback'})
    }
  }
}

// A CLI path is private to the temporary runtime. Accept only inline image bytes.
export async function publishImage(turn:Turn, value:unknown) {
  try {
    const {hash,ext} = raster(value)
    const path = 'Generated-'+hash.slice(0,16)+'.'+ext
    const result = await turn.call({action:'upload',args:{path,base64:value},op:'image-'+hash}) as Result
    if ('change' in result && result.change.state === 'Applied' && result.change.paths.includes(path))
      return '\n\n![Generated image]('+path+')\n\n'
  } catch { /* Do not forward private paths, image data or diagnostics. */ }
  return '\n\nSpace could not save the generated image. Check the image format, size and workspace history.\n\n'
}
