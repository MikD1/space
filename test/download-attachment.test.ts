import assert from 'node:assert/strict'
import { Resolver } from 'node:dns/promises'
import { Duplex } from 'node:stream'
import test, { type TestContext } from 'node:test'
import tls, { type ConnectionOptions } from 'node:tls'
import { downloadAttachment } from '../server/download-attachment.ts'
import { checkAttachment } from '../server/attachments.ts'
import { local } from './control.ts'
import type { Row } from '../shared/model.ts'

const url = 'https://covers.example.org:443/Film%202026.png?width=900'
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
const address = '8.8.8.8'
const headers = 'HTTP/1.1 200 OK\r\nContent-Type: image/png\r\n'

// Keep Node's HTTP parser and cancellation path. Replace DNS and the TLS socket.
function fixture(t:TestContext,reply?:(socket:Duplex)=>void) {
  const dns = t.mock.method(Resolver.prototype,'resolve4',async () => [address])
  const requests:string[] = []
  const connect = t.mock.method(tls,'connect',() => {
    const socket = new Duplex({
      read() {},
      write(chunk,encoding,callback) {
        requests.push(chunk.toString())
        callback()
        reply?.(socket)
      }
    })
    return socket
  })
  return {dns,connect,requests}
}

test('download pins the checked address, verifies the original DNS name and sends only a direct GET',async t => {
  const {dns,connect,requests} = fixture(t,socket => {
    socket.push(headers+'Content-Length: '+png.length+'\r\n\r\n')
    socket.push(png)
  })
  assert.deepEqual(await downloadAttachment(url,t.signal),{data:png,mediaType:'image/png'})
  assert.equal(dns.mock.callCount(),1)
  assert.deepEqual(dns.mock.calls[0].arguments,['covers.example.org'])
  assert.equal(connect.mock.callCount(),1)
  const options = connect.mock.calls[0].arguments[0] as ConnectionOptions
  assert.partialDeepStrictEqual(options,{host:address,port:443,servername:'covers.example.org',rejectUnauthorized:true})
  assert.equal(options.checkServerIdentity,undefined)
  assert.equal(requests.length,1)
  const [method,...fields] = requests[0].trim().split('\r\n')
  assert.equal(method,'GET /Film%202026.png?width=900 HTTP/1.1')
  assert.deepEqual(fields.sort(),[
    'Accept-Encoding: identity','Accept: */*',
    'Connection: close','Host: covers.example.org'
  ])
})

test('invalid schemes, ports, credentials, local names and IP literals fail before DNS',async t => {
  const {dns,connect} = fixture(t)
  for (const value of [
    'http://example.org','file:///poster.png','data:image/png;base64,abc','not a URL',
    'https://user:secret@example.org','https://@example.org','https://example.org:8443',
    'https://localhost','https://example.localhost','https://metadata.google.internal',
    'https://127.0.0.1','https://0x7f000001','https://127.1','https://[::1]',
    'https://[::ffff:7f00:1]','https://8.8.8.8','https://example.org/\r\nX-Test: secret'
  ]) await assert.rejects(downloadAttachment(value,t.signal),/direct public HTTPS URL/)
  assert.equal(dns.mock.callCount(),0)
  assert.equal(connect.mock.callCount(),0)
})

test('any non-public answer blocks the connection, including mixed DNS replies',async t => {
  const {dns,connect} = fixture(t)
  for (const ip of [
    '0.0.0.0','10.1.1.1','100.100.100.200','127.2.3.4','168.63.129.16','169.254.169.254',
    '172.31.255.255','192.0.0.1','192.0.2.1','192.168.1.1','198.19.255.255','198.51.100.1',
    '203.0.113.1','224.0.0.1','255.255.255.255','::ffff:127.0.0.1','::1','bad'
  ]) {
    dns.mock.mockImplementation(async () => [address,ip])
    await assert.rejects(downloadAttachment(url,t.signal),/public IPv4/)
  }
  assert.equal(connect.mock.callCount(),0)
})

test('only bytes and the normalized media type reach the attachment validator',async t => {
  const binary = Buffer.from([0,254,255,1])
  const cases:[string,Buffer,string][] = [
    ['Application/PDF ; version=1.5',Buffer.from('%PDF-1.5'),'application/pdf'],
    ['application/octet-stream',binary,'application/octet-stream'],
    ['',binary,''],
    ['text/html; charset=utf-8',Buffer.from('<html>'),'text/html'],
    ['image/svg+xml',Buffer.from('<svg/>'),'image/svg+xml'],
    ['image/jpeg',png,'image/jpeg'],
    ['image/png',Buffer.from('HTML'),'image/png']
  ]
  let response:Buffer
  fixture(t,socket => socket.push(response))
  for (const [type,data,mediaType] of cases) {
    const header = 'HTTP/1.1 200 OK\r\nContent-Disposition: attachment; filename="../../evil"\r\n'+
      (type ? 'Content-Type: '+type+'\r\n' : '')+'Content-Length: '+data.length+'\r\n\r\n'
    response = Buffer.concat([Buffer.from(header),data])
    assert.deepEqual(await downloadAttachment(url,t.signal),{data,mediaType})
  }
})

test('BMP and AVIF require complete containers with pixel data',() => {
  // Two black 2-by-2 samples encoded with FFmpeg.
  const bmp = Buffer.from('Qk1GAAAAAAAAADYAAAAoAAAAAgAAAAIAAAABABgAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','base64')
  const avif = Buffer.from(
    'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1'+
    'cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAAbAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAA'+
    'AQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAAACAAAAAgAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAAT'+
    'Y29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAAjbWRhdAoJAAAAAAZ//MAgMg4QAMAAAAKAAAAAsBNLKA==','base64')
  for (const [type,data] of [['bmp',bmp],['avif',avif]] as const) {
    const verify = (bytes:Buffer) => checkAttachment('image.'+type,bytes,'image/'+type)
    verify(data)
    for (const end of [12,26,data.length-1]) assert.throws(() => verify(data.subarray(0,end)),/image format/)
  }
  bmp.writeUInt32LE(0,18)
  assert.throws(() => checkAttachment('image.bmp',bmp,'image/bmp'),/image format/)
  avif.write('free',avif.indexOf('mdat'))
  assert.throws(() => checkAttachment('image.avif',avif,'image/avif'),/image format/)
})

test('only a safe local filename and matching file can reach history from a public response',async t => {
  const {app,send,call} = await local(t)
  await send('download')
  let response:Buffer
  const {dns} = fixture(t,socket => socket.push(response))
  const save = (name:string,op='download') => call('downloadAttachment',{name,url},op) as Promise<{change:Row}>
  for (const name of ['../film.pdf','/tmp/film.pdf','a\\file.bin','A/.gitignore','.gitattributes','Bad.VIEW.md',
    'x\n.pdf','file\u202Ecod.exe','文'.repeat(100)+'.pdf'])
    await assert.rejects(save(name),/Invalid arguments/)
  assert.equal(dns.mock.callCount(),0)

  function serve(type:string,data:Buffer) {
    response = Buffer.concat([Buffer.from('HTTP/1.1 200 OK\r\nContent-Type: '+type+'\r\n'+
      'Content-Disposition: attachment; filename="../../site-supplied.js"\r\nContent-Length: '+data.length+'\r\n\r\n'),data])
  }
  for (const [name,type,data] of [
    ['poster.png','image/svg+xml',Buffer.from('<svg/>')],
    ['poster.png','image/jpeg',png],['poster.jpg','image/jpeg',png],
    ['poster.png','image/png',Buffer.from('not an image')],
    ['poster.png','text/html',png],['file.csv','text/html',Buffer.from('Login required')],
    ['file.zip','application/octet-stream',Buffer.from('  <!DOCTYPE html><title>Error</title>')],
    ['file.md','application/octet-stream',Buffer.from([0,255])],
    ['guide.pdf','application/pdf',Buffer.from('Not a PDF')]
  ] as const) {
    serve(type,data)
    await assert.rejects(save(name),/Attachment download/)
  }
  assert.deepEqual(app.workspace.history.rows(),[])
  const bytes = Buffer.from([0,1,2,255,254,0])
  serve('application/octet-stream',bytes)
  const {change} = await save('Материалы (2026).custom')
  const [path] = change.paths
  assert.match(path,/^\.space\/attachments\/\d{4}-\d{2}\/Материалы \(2026\)\.custom$/)
  assert.deepEqual(app.workspace.store.read(path),bytes)
  assert.match(app.workspace.store.git(['ls-tree','HEAD','--',path]).toString(),/^100644 blob/)
  await assert.rejects(call('pasteImage',{path:'outside.custom',base64:bytes.toString('base64')},'raw'),/User action required/)
})

test('redirects, error status, compression, empty files and excess length all fail closed',async t => {
  const replies:[string,RegExp][] = [
    ['HTTP/1.1 302 Found\r\nLocation: https://elsewhere.example.org/\r\n\r\n',/Redirects/],
    [headers.replace('200 OK','403 Forbidden')+'\r\n',/another public source/],
    [headers+'Content-Encoding: gzip\r\n\r\n',/without HTTP compression/],
    [headers+'Transfer-Encoding: gzip, chunked\r\n\r\n3\r\nabc\r\n0\r\n\r\n',/without HTTP compression/],
    [headers+'Content-Length: 0\r\n\r\n',/empty/],
    [headers+'Content-Length: 20971521\r\n\r\n',/20 MiB/]
  ]
  let response:string
  const {connect} = fixture(t,socket => socket.push(response))
  for (const [value,message] of replies) {
    response = value
    await assert.rejects(downloadAttachment(url,t.signal),message)
  }
  assert.equal(connect.mock.callCount(),replies.length)
})

test('a stream error never discloses socket diagnostics or returns partial bytes',async t => {
  fixture(t,socket => {
    socket.push(headers+'Content-Length: 100\r\n\r\npartial')
    socket.destroy(Error('PRIVATE_TLS'))
  })
  await assert.rejects(downloadAttachment(url,t.signal),/^Error: Attachment download failed\. Check the URL and network or try another public source\.$/)
})

test('the byte limit also applies to chunked attachments without a declared length',async t => {
  const block = Buffer.alloc(1024*1024)
  fixture(t,socket => {
    socket.push(headers+'Transfer-Encoding: chunked\r\n\r\n')
    for (let i=0;i<21;i++) {
      socket.push(block.length.toString(16)+'\r\n')
      socket.push(block)
      socket.push('\r\n')
    }
  })
  await assert.rejects(downloadAttachment(url,t.signal),/20 MiB/)
})

test('stop cancels the outstanding DNS lookup and keeps resolver details private',async t => {
  const {dns,connect} = fixture(t)
  const pending = Promise.withResolvers<string[]>()
  dns.mock.mockImplementation(() => pending.promise)
  t.mock.method(Resolver.prototype,'cancel',() => pending.reject(Error('PRIVATE_DNS')))
  const stop = new AbortController()
  const download = downloadAttachment(url,stop.signal)
  stop.abort()
  await assert.rejects(download,/^Error: Attachment download stopped\.$/)
  dns.mock.mockImplementation(async () => { throw Error('PRIVATE_DNS') })
  await assert.rejects(downloadAttachment(url,t.signal),/^Error: Attachment download failed\. Check the URL and network or try another public source\.$/)
  assert.equal(connect.mock.callCount(),0)
})

for (const reason of ['stop','timeout']) test(reason+' closes a stalled response',async t => {
  const stop = new AbortController(), timeout = new AbortController()
  const clock = t.mock.method(AbortSignal,'timeout',() => timeout.signal)
  const ready = Promise.withResolvers<Duplex>()
  fixture(t,socket => {
    socket.push(headers+'Content-Length: 100\r\n\r\npartial')
    ready.resolve(socket)
  })
  const download = downloadAttachment(url,stop.signal)
  const socket = await ready.promise
  assert.deepEqual(clock.mock.calls[0].arguments,[15_000])
  if (reason === 'stop') stop.abort()
  else timeout.abort()
  await assert.rejects(download,reason === 'stop' ? /stopped/ : /timed out/)
  assert.equal(socket.destroyed,true)
})
