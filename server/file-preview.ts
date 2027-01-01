import { extname } from 'node:path'
import { pdfPath, type FilePreviewData } from '../shared/api.ts'
import { markdownPath } from '../shared/tabs.ts'
import type { Store } from './store.ts'

const MiB = 1024 * 1024
const images: Record<string,string> = {
  '.png':'image/png','.jpeg':'image/jpeg','.jpg':'image/jpeg','.gif':'image/gif',
  '.avif':'image/avif','.bmp':'image/bmp','.webp':'image/webp'
}

export function imageMime(path:string) {
  return images[extname(path).toLowerCase()]
}

export function preview(store:Store,path:string,base:string):FilePreviewData {
  if (markdownPath(path)) throw Error('File preview unavailable.')
  if (pdfPath(path)) {
    const {size,data} = store.readPreview(path,base,32*MiB,'PDFs over 32 MiB cannot be previewed.')
    if (!data.toString('utf8',0,512).trimStart().startsWith('%PDF-')) throw Error('Invalid PDF header.')
    return {kind:'pdf',size,base64:data.toString('base64')}
  }
  const mime = imageMime(path)
  if (mime) {
    const {size,data} = store.readPreview(path,base,20*MiB,'Images over 20 MiB cannot be previewed.')
    return {kind:'image',size,mime,base64:data.toString('base64')}
  }
  const {size,data} = store.readPreview(path,base,MiB)
  if (!data.includes(0)) {
    const truncated = size > data.length
    try {
      // Streaming holds back an incomplete character at the preview boundary.
      const text = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(data,{stream:truncated})
      return {kind:'text',size,truncated,text}
    } catch { /* Invalid UTF-8. Show file details only. */ }
  }
  return {kind:'binary',size}
}
