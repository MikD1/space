import { incoming } from './incoming.ts'

// Temporary Markdown opens in the same read-only preview as other text.
export const markdownPath = (path: string) => /\.md$/i.test(path) && !incoming(path)

// A file can itself be named "history", "view:tasks" or "file:Note.md".
export const tabFileTarget = (path: string) => 'file:' + path
export const tabFilePath = (target: string) => target.startsWith('file:') ? target.slice(5) : undefined
