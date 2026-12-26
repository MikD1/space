import { isUtf8 } from 'node:buffer'
import { extname } from 'node:path'
import { z } from 'zod'
import { imageType } from './agent-images.ts'

export const downloadArgs = z.strictObject({
  url:z.string().min(1).max(4096).describe('Direct public HTTPS file URL without private data or secrets. No redirects. Maximum 20 MiB.'),
  name:z.string().max(255).regex(/^[\p{L}\p{N}_-][\p{L}\p{N}\p{M} ._()+-]*\.[a-zA-Z0-9][a-zA-Z0-9_+-]{0,31}$/u)
    .refine(name => Buffer.byteLength(name) <= 255 && !/\.view\.md$/i.test(name))
    .describe('Local filename with extension, e.g. Dune-2021.jpg or Report.pdf. No folder, leading dot or .view.md suffix.')
})

// Keep arbitrary files as opaque bytes. Check common error pages and
// formats Space interprets from their extensions before publishing.
export function checkAttachment(name:string, data:Buffer, mediaType:string) {
  const suffix = extname(name).slice(1).toLowerCase()
  const header = data.toString('utf8',0,512).trimStart()
  if (!['html','htm','xhtml'].includes(suffix) && (['text/html','application/xhtml+xml'].includes(mediaType) ||
      /^(?:<!doctype\s+html\b|<html\b)/i.test(header)))
    throw Error('Attachment download returned a web page. Use a direct file URL.')
  if (suffix === 'md' && (!isUtf8(data) || data.includes(0)))
    throw Error('Attachment download requires UTF-8 text for Markdown.')
  if (suffix === 'pdf' && !header.startsWith('%PDF-'))
    throw Error('Attachment download did not return a PDF.')
  if (['png','jpg','jpeg','gif','webp','bmp','avif'].includes(suffix)) {
    const format = suffix === 'jpg' ? 'jpeg' : suffix
    const invalid = 'Attachment download did not match the requested image format. Check the filename and direct URL.'
    if (mediaType && mediaType !== 'application/octet-stream' && mediaType !== 'image/'+format)
      throw Error(invalid)
    if (format === 'bmp') {
      if (data.length < 26 || data.toString('ascii',0,2) !== 'BM') throw Error(invalid)
    } else if (format === 'avif') {
      if (!/^ftypavi[fs]$/.test(data.toString('latin1',4,12))) throw Error(invalid)
    } else {
      try {
        if (imageType(data) !== (format === 'jpeg' ? 'jpg' : format)) throw Error()
      } catch { throw Error(invalid) }
    }
  }
}
