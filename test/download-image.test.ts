import assert from 'node:assert/strict'
import { Resolver } from 'node:dns/promises'
import { Duplex } from 'node:stream'
import test, { type TestContext } from 'node:test'
import tls, { type ConnectionOptions } from 'node:tls'
import { downloadImage } from '../server/download-image.ts'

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
  assert.deepEqual(await downloadImage(url,t.signal),png)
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
    'Accept-Encoding: identity','Accept: image/png, image/jpeg, image/gif, image/webp',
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
  ]) await assert.rejects(downloadImage(value,t.signal),/direct public HTTPS URL/)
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
    await assert.rejects(downloadImage(url,t.signal),/public IPv4/)
  }
  assert.equal(connect.mock.callCount(),0)
})

test('a redirect, error page, compressed or invalid image, and excess length all fail closed',async t => {
  const data = (head:string) => Buffer.concat([Buffer.from(head+'Content-Length: '+png.length+'\r\n\r\n'),png])
  const replies:[Buffer|string,RegExp][] = [
    ['HTTP/1.1 302 Found\r\nLocation: https://elsewhere.example.org/\r\n\r\n',/Redirects/],
    [headers.replace('200 OK','403 Forbidden')+'\r\n',/another public source/],
    [headers.replace('image/png','text/html')+'\r\n',/requires PNG/],
    [headers.replace('image/png','image/svg+xml')+'\r\n',/requires PNG/],
    [headers+'Content-Encoding: gzip\r\n\r\n',/without HTTP compression/],
    [headers+'Content-Length: 0\r\n\r\n',/empty/],
    [headers+'Content-Length: 20971521\r\n\r\n',/20 MiB/],
    [data(headers.replace('image/png','image/jpeg')),/format/],
    [headers+'Content-Length: 4\r\n\r\nHTML',/format/]
  ]
  let response:Buffer|string
  const {connect} = fixture(t,socket => socket.push(response))
  for (const [value,message] of replies) {
    response = value
    await assert.rejects(downloadImage(url,t.signal),message)
  }
  assert.equal(connect.mock.callCount(),replies.length)
})

test('a stream error never discloses socket diagnostics or returns partial bytes',async t => {
  fixture(t,socket => {
    socket.push(headers+'Content-Length: 100\r\n\r\npartial')
    socket.destroy(Error('PRIVATE_TLS'))
  })
  await assert.rejects(downloadImage(url,t.signal),/^Error: Image download failed\. Check the URL and network or try another public source\.$/)
})

test('the byte limit also applies to chunked images without a declared length',async t => {
  const block = Buffer.alloc(1024*1024)
  fixture(t,socket => {
    socket.push(headers+'Transfer-Encoding: chunked\r\n\r\n')
    for (let i=0;i<21;i++) {
      socket.push(block.length.toString(16)+'\r\n')
      socket.push(block)
      socket.push('\r\n')
    }
  })
  await assert.rejects(downloadImage(url,t.signal),/20 MiB/)
})

test('stop cancels the outstanding DNS lookup and keeps resolver details private',async t => {
  const {dns,connect} = fixture(t)
  const pending = Promise.withResolvers<string[]>()
  dns.mock.mockImplementation(() => pending.promise)
  t.mock.method(Resolver.prototype,'cancel',() => pending.reject(Error('PRIVATE_DNS')))
  const stop = new AbortController()
  const download = downloadImage(url,stop.signal)
  stop.abort()
  await assert.rejects(download,/^Error: Image download stopped\.$/)
  dns.mock.mockImplementation(async () => { throw Error('PRIVATE_DNS') })
  await assert.rejects(downloadImage(url,t.signal),/^Error: Image download failed\. Check the URL and network or try another public source\.$/)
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
  const download = downloadImage(url,stop.signal)
  const socket = await ready.promise
  assert.deepEqual(clock.mock.calls[0].arguments,[15_000])
  if (reason === 'stop') stop.abort()
  else timeout.abort()
  await assert.rejects(download,reason === 'stop' ? /stopped/ : /timed out/)
  assert.equal(socket.destroyed,true)
})
