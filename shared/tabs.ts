// Existing Markdown targets are literal paths, even when a name starts
// with "file:". Tag other files to distinguish them from blank and history.
export const markdownPath = (path: string) => /\.md$/i.test(path)
export const tabFileTarget = (path: string) => markdownPath(path) ? path : 'file:' + path
export const tabFilePath = (target: string) => markdownPath(target) ? target :
  target.startsWith('file:') ? target.slice(5) : undefined
