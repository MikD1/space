import { Resolver } from 'node:dns/promises'
import type { IncomingMessage } from 'node:http'
import { get } from 'node:https'
import { BlockList, isIPv4 } from 'node:net'
import { networkInterfaces } from 'node:os'

const maxBytes = 20 * 1024 * 1024
type Attachment = {data:Buffer,mediaType:string}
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
      throw new DownloadError('Attachment download requires a host with public IPv4 addresses.')
    return addresses[0]
  } finally { signal.removeEventListener('abort',cancel) }
}

async function readAttachment(response:IncomingMessage) {
  try {
    const {statusCode,headers} = response
    if (statusCode && statusCode >= 300 && statusCode < 400)
      throw new DownloadError('Attachment download needs a direct file URL. Redirects are disabled.')
    if (statusCode !== 200)
      throw new DownloadError('Attachment download failed. Try another public source.')
    const mediaType = headers['content-type']?.split(';')[0].trim().toLowerCase() ?? ''
    if ((headers['content-encoding'] ?? 'identity').toLowerCase() !== 'identity' ||
        (headers['transfer-encoding'] ?? 'chunked').toLowerCase() !== 'chunked')
      throw new DownloadError('Attachment download requires a response without HTTP compression.')
    const tooLarge = 'Attachment download exceeds 20 MiB.'
    if (Number(headers['content-length']) > maxBytes) throw new DownloadError(tooLarge)
    const parts:Buffer[] = []
    let bytes = 0
    for await (const part of response) {
      bytes += part.length
      if (bytes > maxBytes) throw new DownloadError(tooLarge)
      parts.push(part)
    }
    if (!response.complete || !bytes) throw new DownloadError('Attachment download was empty or incomplete.')
    return {data:Buffer.concat(parts,bytes),mediaType}
  } finally { response.destroy() }
}

export async function downloadAttachment(url:string,stop:AbortSignal):Promise<Attachment> {
  const target = URL.parse(url)
  if (!target || !/^https:\/\/[^/@?#]+(?:[/?]|$)/i.test(url) || /[\\#\x00-\x20\x7f]/.test(url) ||
      target.protocol !== 'https:' || target.port || target.username || target.password ||
      target.hostname.length > 253 || isIPv4(target.hostname) ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(target.hostname) ||
      /(?:^|\.)(?:localhost|local|internal|localdomain|onion|home\.arpa)$/.test(target.hostname))
    throw new DownloadError('Attachment download requires a direct public HTTPS URL with a DNS name and no credentials.')

  const signal = AbortSignal.any([stop,AbortSignal.timeout(15_000)])
  try {
    signal.throwIfAborted()
    const hostname = await addressFor(target.hostname,signal)
    signal.throwIfAborted()
    // Connect once to the checked IP, keeping the original name for TLS and Host.
    // A one-use agent avoids shared sockets and environment proxy settings.
    return await new Promise<Attachment>((resolve,reject) => {
      get({
        hostname,port:443,servername:target.hostname,rejectUnauthorized:true,agent:false,signal,
        path:target.pathname+target.search,
        headers:{Host:target.hostname,Accept:'*/*','Accept-Encoding':'identity'}
      },response => readAttachment(response).then(resolve,reject)).on('error',reject)
    })
  } catch (error) {
    if (signal.aborted) throw new DownloadError(stop.aborted ? 'Attachment download stopped.' : 'Attachment download timed out.')
    if (error instanceof DownloadError) throw error
    // DNS, TLS and parser diagnostics can disclose host, URL and response details.
    throw new DownloadError('Attachment download failed. Check the URL and network or try another public source.')
  }
}
