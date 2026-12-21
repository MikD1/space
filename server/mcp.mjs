// Codex launches this bridge on stdio. Each runtime can see exactly one socket.
import { connect } from 'node:net'
const socket = connect('/runtime/space.sock')
socket.on('error', () => process.exit(1))
socket.on('close', () => process.exit())
process.stdin.pipe(socket).pipe(process.stdout)
