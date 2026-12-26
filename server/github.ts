import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from 'smol-toml'
import { z } from 'zod'

export const githubUrl = 'https://api.githubcopilot.com/mcp/readonly'
const reads = [
  'get_me','search_repositories','search_code','get_file_contents','get_file_blame',
  'list_branches','list_commits','get_commit','search_commits','list_tags','get_tag',
  'list_releases','get_latest_release','get_release_by_tag'
]

// Ignore other servers. Decline a GitHub entry with policies or transports
// we cannot preserve, including custom headers and tool approval overrides.
const servers = z.object({
  github:z.strictObject({
    url:z.literal(githubUrl),
    bearer_token_env_var:z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
    enabled:z.literal(true).optional(),
    enabled_tools:z.array(z.string()).optional(),
    disabled_tools:z.array(z.string()).optional()
  })
})

function readConfig(home:string, root:string) {
  const path = resolve(home,'config.toml')
  const workspace = realpathSync(root)
  if (workspace === '/' || path.startsWith(workspace+'/')) return
  const fd = openSync(path,constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW)
  try {
    const file = fstatSync(fd)
    if (!file.isFile() || file.nlink !== 1 || file.uid !== process.getuid!() || file.size > 1024*1024 ||
        realpathSync('/proc/self/fd/'+fd) !== path) return
    const bytes = Buffer.alloc(file.size+1)
    if (readSync(fd,bytes) !== file.size) return
    const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,file.size))
    return parse(text,{unsafeKeyBehaviour:'throw'}).mcp_servers
  } finally { closeSync(fd) }
}

export function githubConnection(home:string, root:string, env:NodeJS.ProcessEnv) {
  try {
    const {github} = servers.parse(readConfig(home,root))
    const name = github.bearer_token_env_var
    if (!Object.hasOwn(env,name)) return
    const token = env[name]
    if (!token || token.length > 4096 || !/^[A-Za-z0-9._~+/-]+=*$/.test(token)) return
    const tools = reads.filter(tool => (!github.enabled_tools || github.enabled_tools.includes(tool)) &&
      !github.disabled_tools?.includes(tool))
    if (tools.length) return {token,tools}
  } catch {
    // Missing or malformed optional configuration must never block Codex.
    // Parser errors can contain private text from unrelated configuration.
    return
  }
}
