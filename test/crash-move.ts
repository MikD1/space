// The parent owns a disposable workspace. Kill the service process without
// unwinding a single finally block, just as a VM shutdown would.
import { start } from '../server/http.ts'
import { connectFixture } from './fixture.ts'

const [root,phase] = process.argv.slice(2)
const service = await start(root,0,{
  connect:connectFixture,
  async run(turn) {
    const store = service.workspace.store
    store['fault'] = point => {
      if (point === phase) process.kill(process.pid,'SIGKILL')
    }
    await turn.call({action:'move',args:{path:'A.md',to:'B.md',base:store.revision('A.md')},op:'move'})
    throw Error('Move missed crash point')
  }
})
await service.execute('window','agent',{action:'connect'})
await service.execute('window','agent',{action:'send',conversation:'case',id:'move',text:'Move the note',context:{timezone:'UTC'}})
