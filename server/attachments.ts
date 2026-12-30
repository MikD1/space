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

function bitmap(data:Buffer) {
  if (data.length < 26 || data.toString('latin1',0,2) !== 'BM' || data.readUInt32LE(2) !== data.length)
    return false
  const pixels = data.readUInt32LE(10), dib = data.readUInt32LE(14)
  if (pixels < 14+dib || pixels >= data.length || dib !== 12 && dib < 40) return false
  const width = dib === 12 ? data.readUInt16LE(18) : data.readInt32LE(18)
  const height = dib === 12 ? data.readUInt16LE(20) : Math.abs(data.readInt32LE(22))
  const planes = data.readUInt16LE(dib === 12 ? 22 : 26), bits = data.readUInt16LE(dib === 12 ? 24 : 28)
  if (planes !== 1 || width <= 0 || !height) return false
  if (dib >= 40 && data.readUInt32LE(30)) {
    const size = data.readUInt32LE(34)
    return size > 0 && size <= data.length-pixels
  }
  return bits > 0 && Math.ceil(width*bits/32)*4*height <= data.length-pixels
}

// Check the AVIF file type, metadata and media boxes without decoding pixels.
function avif(data:Buffer) {
  let brand = false, metadata = false, media = false
  for (let at=0; at<data.length;) {
    if (at+8 > data.length) return false
    const type = data.toString('latin1',at+4,at+8)
    let size = data.readUInt32BE(at) || data.length-at
    const start = at+(size === 1 ? 16 : 8)
    if (start > data.length) return false
    if (size === 1) size = Number(data.readBigUInt64BE(at+8))
    const end = at+size
    if (end < start || end > data.length) return false
    if (type === 'ftyp' && end-start >= 8) {
      for (let i=start; i+4<=end; i+=4) {
        if (i !== start+4 && /^avi[fs]$/.test(data.toString('latin1',i,i+4))) {
          brand = true
          break
        }
      }
    }
    if ((type === 'meta' || type === 'moov') && end-start > 8) metadata = true
    if (type === 'mdat' && end > start) media = true
    at = end
  }
  return brand && metadata && media
}

export function matchesImage(format:string,data:Buffer) {
  if (format === 'bmp') return bitmap(data)
  if (format === 'avif') return avif(data)
  try { return imageType(data) === (format === 'jpeg' ? 'jpg' : format) }
  catch { return false }
}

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
    if (!['','application/octet-stream','image/'+format].includes(mediaType) || !matchesImage(format,data))
      throw Error('Attachment download did not match the requested image format. Check the filename and direct URL.')
  }
}
