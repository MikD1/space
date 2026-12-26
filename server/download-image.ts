import { Resolver } from 'node:dns/promises'
import type { IncomingMessage } from 'node:http'
import { get } from 'node:https'
import { BlockList, isIPv4 } from 'node:net'
import { networkInterfaces } from 'node:os'
import { imageType } from './agent-images.ts'

const maxBytes = 20 * 1024 * 1024
const formats = ['image/png','image/jpeg','image/gif','image/webp']
class DownloadError extends Error {}

// Exclude IANA special-purpose IPv4 blocks, multicast and the Azure host address.
// https://www.iana.org/assignments/iana-ipv4-special-registry/
const blocked = new BlockList()
for (const [network,prefix] of [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],
  ['168.63.129.16',32],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],
  ['192.0.2.0',24],['192.31.196.0',24],['192.52.193.0',24],['192.88.99.0',24],
  ['192.168.0.0',16],['192.175.48.0',24],['198.18.0.0',15],['198.51.100.0',24],
  ['203.0.113.0',24],['224.0.0.0',3]
] as const) blocked.addSubnet(network,prefix)

async function addressFor(host:string,signal:AbortSignal) {
  const resolver = new Resolver()
  const cancel = () => resolver.cancel()
  signal.addEventListener('abort',cancel,{once:true})
  try {
    const addresses = await resolver.resolve4(host)
    const local = new Set(Object.values(networkInterfaces()).flat().map(i => i?.address))
    if (!addresses.length || addresses.some(ip => !isIPv4(ip) || blocked.check(ip) || local.has(ip)))
      throw new DownloadError('Image download requires a host with public IPv4 addresses.')
    return addresses[0]
  } finally { signal.removeEventListener('abort',cancel) }
}

async function readImage(response:IncomingMessage) {
  try {
    const {statusCode,headers} = response
    if (statusCode && statusCode >= 300 && statusCode < 400)
      throw new DownloadError('Image download needs a direct image URL. Redirects are disabled.')
    if (statusCode !== 200)
      throw new DownloadError('Image download failed. Try another public source.')
    const type = headers['content-type']?.split(';')[0].trim().toLowerCase()
    if (!type || !formats.includes(type) || (headers['content-encoding'] ?? 'identity') !== 'identity')
      throw new DownloadError('Image download requires PNG, JPEG, GIF or WebP without HTTP compression.')
    const tooLarge = 'Image download exceeds 20 MiB.'
    if (Number(headers['content-length']) > maxBytes) throw new DownloadError(tooLarge)
    const parts:Buffer[] = []
    let bytes = 0
    for await (const part of response) {
      bytes += part.length
      if (bytes > maxBytes) throw new DownloadError(tooLarge)
      parts.push(part)
    }
    if (!response.complete || !bytes) throw new DownloadError('Image download was empty or incomplete.')
    const data = Buffer.concat(parts,bytes)
    const invalid = 'Image download did not match the advertised image format.'
    let ext:string
    try { ext = imageType(data) } catch { throw new DownloadError(invalid) }
    if (type !== 'image/'+(ext === 'jpg' ? 'jpeg' : ext)) throw new DownloadError(invalid)
    return data
  } finally { response.destroy() }
}

export async function downloadImage(url:string, stop:AbortSignal):Promise<Buffer> {
  const target = URL.parse(url)
  if (!target || !/^https:\/\/[^/@?#]+(?:[/?]|$)/i.test(url) || /[\\#\x00-\x20\x7f]/.test(url) ||
      target.protocol !== 'https:' || target.port || target.username || target.password ||
      target.hostname.length > 253 || isIPv4(target.hostname) ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(target.hostname) ||
      /(?:^|\.)(?:localhost|local|internal|localdomain|onion|home\.arpa)$/.test(target.hostname))
    throw new DownloadError('Image download requires a direct public HTTPS URL with a DNS name and no credentials.')

  const signal = AbortSignal.any([stop,AbortSignal.timeout(15_000)])
  try {
    signal.throwIfAborted()
    const hostname = await addressFor(target.hostname,signal)
    signal.throwIfAborted()
    // Connect once to the checked IP, keeping the original name for TLS and Host.
    // A one-use agent avoids shared sockets and environment proxy settings.
    return await new Promise<Buffer>((resolve,reject) => {
      get({
        hostname,port:443,servername:target.hostname,rejectUnauthorized:true,agent:false,signal,
        path:target.pathname+target.search,
        headers:{Host:target.hostname,Accept:formats.join(', '),'Accept-Encoding':'identity'}
      },response => readImage(response).then(resolve,reject)).on('error',reject)
    })
  } catch (error) {
    if (signal.aborted) throw new DownloadError(stop.aborted ? 'Image download stopped.' : 'Image download timed out.')
    if (error instanceof DownloadError) throw error
    // DNS, TLS and parser diagnostics can disclose host, URL and response details.
    throw new DownloadError('Image download failed. Check the URL and network or try another public source.')
  }
}
