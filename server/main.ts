import { start } from './http.ts'

const root = process.argv[2]
try {
  if (!root || process.argv.length !== 3) throw Error('Usage: npm start -- /path/to/existing/workspace')
  const service = await start(root, Number(process.env.PORT ?? 4317))
  console.log('Space is ready at ' + service.url)
  const shutdown = () => service.close().catch(error => {
    console.error('Unable to finish pending changes. Check the workspace on restart.', error)
    process.exitCode = 1
  })
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
} catch (error) {
  console.error('Unable to open', root ?? 'workspace', error instanceof Error ? error.message : error)
  process.exitCode = 1
}
