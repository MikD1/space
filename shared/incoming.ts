// Only the workspace root reserves this name. A nested Incoming is ordinary.
export function incoming(path: string) {
  return path === 'Incoming' || path.startsWith('Incoming/')
}
