import { csvLinkPath } from './csv-links.ts'

// A known shared attachment can be linked, but folder reads never enumerate .space.
export function validFileFolder(path:string) {
  return path === '' || (csvLinkPath(path) && !/^\.space(?:\/|$)/i.test(path))
}

export function ordinaryViewFile(path:string) {
  return path !== '' && validFileFolder(path) && !/\.view\.md$/i.test(path)
}
