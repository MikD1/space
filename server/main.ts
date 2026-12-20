import { start } from './http.ts'

const root = process.argv[2]
try {
  if (!root || process.argv.length !== 3) throw Error('Usage: npm start -- /path/to/existing/workspace')
  const service = await start(root, Number(process.env.PORT ?? 4317))
  console.log('Space is ready at ' + service.url)
  process.once('SIGINT', () => service.close())
  process.once('SIGTERM', () => service.close())
} catch (error) {
  console.error('Unable to open', root ?? 'workspace', error instanceof Error ? error.message : error)
  process.exitCode = 1
}
