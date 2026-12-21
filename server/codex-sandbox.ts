import { spawn } from 'node:child_process'
import { accessSync, closeSync, constants, fstatSync, lstatSync, openSync, realpathSync, readdirSync } from 'node:fs'
import type { Readable } from 'node:stream'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export class Disconnected extends Error { override name = 'Disconnected' }
export const isolation = 'Codex isolation failed. Install bubblewrap and enable Linux user namespaces.'
export const login = 'Sign in with ChatGPT using codex login --device-auth in the VM. Use file credential storage and reconnect.'
const cli = 'Install the native Codex CLI 0.177.1 on PATH in the VM and reconnect.'
export type Options = {
  // Protocol tests run entirely offline with a disposable login directory.
  offline?: {home:string, executable?:string, bwrap?:string, provider?:string}
}

const sdk = fileURLToPath(new URL('../sdk', import.meta.url))
const bridge = fileURLToPath(new URL('./mcp.mjs', import.meta.url))
const baseline = [
  '--die-with-parent','--new-session','--unshare-all','--unshare-user','--disable-userns',
  '--cap-drop','ALL','--clearenv','--hostname','space','--setenv','LANG','C.UTF-8',
  '--ro-bind','/usr/lib','/usr/lib','--symlink','usr/lib','/lib',
  '--ro-bind-try','/usr/lib64','/usr/lib64','--symlink','usr/lib64','/lib64',
  '--proc','/proc','--dev','/dev','--tmpfs','/tmp',
  '--ro-bind',process.execPath,'/runtime/node'
]

function discover() {
  for (const dir of (process.env.PATH ?? '').split(':')) {
    if (!isAbsolute(dir)) continue
    try {
      const file = realpathSync(join(dir,'codex'))
      accessSync(file,constants.X_OK)
      if (lstatSync(file).isFile()) return file
    } catch { /* Continue with the next PATH entry. */ }
  }
  throw new Disconnected(cli)
}

const disabled = [
  'shell_tool','unified_exec','view_image','code_mode','plugins','hooks','apps','multi_agent',
  'browser_use','computer_use','image_generation','workspace_dependencies','shell_snapshot',
  'skill_mcp_dependency_install'
]
const inside = (parent:string, path:string) => path === parent || path.startsWith(parent + '/')

// The networked runtime has no workspace, shell, user config, browser
// profile or inherited environment. Only the trusted CLI sees auth.json.
export function appServer(root:string, socket:string, options:Options) {
  const {offline} = options
  const binary = offline?.executable ?? discover()
  const home = resolve(offline?.home ?? process.env.CODEX_HOME ?? join(homedir(),'.codex'))
  const auth = join(home,'auth.json')
  try {
    accessSync(binary,constants.X_OK)
  } catch { throw new Disconnected(cli) }
  try {
    const folder = realpathSync(root)
    if (folder === '/' || inside(folder,'/tmp') || inside(folder,home) || inside(home,folder) ||
        inside(folder,realpathSync(binary)) || inside(folder,homedir())) throw Error()
    const file = lstatSync(auth,{throwIfNoEntry:false})
    if (file && (offline?.provider || !file.isFile() || file.nlink !== 1 || inside(folder,realpathSync(auth)))) throw Error()
    const args = [
      ...baseline, ...(offline ? [] : ['--share-net']),
      '--ro-bind','/etc/ssl/certs/ca-certificates.crt','/etc/ssl/certs/ca-certificates.crt',
      '--ro-bind','/etc/resolv.conf','/etc/resolv.conf',
      '--ro-bind',binary,'/runtime/codex','--ro-bind',bridge,'/runtime/mcp.mjs',
      '--ro-bind',socket,'/runtime/space.sock',
      '--tmpfs','/home','--dir','/home/codex',
      ...(file ? ['--ro-bind',auth,'/home/codex/auth.json'] : []),
      '--setenv','HOME','/home','--setenv','CODEX_HOME','/home/codex','--setenv','PATH','/runtime',
      '--dir','/space','--chdir','/space',
      ...(offline?.provider ? ['--ro-bind',offline.provider,'/runtime/provider.mjs'] : []),
      '--remount-ro','/','--',
      ...(offline?.provider ? ['/runtime/node','/runtime/provider.mjs'] : []),
      '/runtime/codex','app-server','--stdio','--strict-config',
      ...disabled.flatMap(key => ['--disable',key]),
      '-c','forced_login_method="chatgpt"','-c','cli_auth_credentials_store="file"',
      '-c','web_search="disabled"','-c','projects."/space".trust_level="trusted"',
      // Delegate only these two private entry points to the Space service.
      // It verifies the attempt, isolates scripts and requires user confirmation for deletion.
      '-c','mcp_servers.space={command="/runtime/node",args=["/runtime/mcp.mjs"],tool_timeout_sec=3600,'+
        'required=true,omit_tools_from=["deferred","code_mode"],enabled_tools=["space","run_script"],'+
        'tools={space={approval_mode="approve"},run_script={approval_mode="approve"}}}'
    ]
    return spawn(offline?.bwrap ?? '/usr/bin/bwrap',args,{env:{},stdio:['pipe','pipe','ignore']})
  } catch { throw new Disconnected(isolation) }
}

// Pin every workspace bind source before launching bwrap. A rename or a
// replacement symlink cannot redirect a mount into a different host folder.
function workspace(root:string, empty:string, fds:number[]) {
  const args:string[] = []
  function pin(path:string, target?:string) {
    const fd = openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
    if (target) {
      args.push('--ro-bind-fd',String(fds.length+3),target)
      fds.push(fd)
    }
    return fd
  }
  const walk = (folder:string,path:string) => {
    for (const name of readdirSync(folder)) {
      const relative = join(path,name), from = join(folder,name), to = join('/workspace',relative)
      const entry = lstatSync(from)
      if (path === '.space' && /^(pending|changes|chats|assignments|tabs\.md|settings\.md)$/i.test(name)) continue
      if (relative === '.space') {
        if (!entry.isDirectory()) throw Error()
        // Hide all service records, even ones created during a script.
        args.push('--tmpfs',to)
        const space = pin(from)
        try { walk('/proc/self/fd/'+space,relative) } finally { closeSync(space) }
        args.push('--remount-ro',to)
        continue
      }
      if (name.toLowerCase() === '.git' && entry.isSymbolicLink()) throw Error()
      if (entry.isSymbolicLink()) continue // Resolved only inside the private mount namespace.
      if (name.toLowerCase() === '.git' || !entry.isDirectory() && (!entry.isFile() || entry.nlink !== 1)) {
        if (path !== '.space') args.push('--ro-bind',entry.isDirectory() ? empty : '/dev/null',to)
        continue
      }
      const source = path === '.space' ? pin(from,to) : undefined
      if (source !== undefined) {
        const file = fstatSync(source)
        if (file.ino !== entry.ino || file.dev !== entry.dev) throw Error()
      }
      if (entry.isDirectory()) walk(source === undefined ? from : '/proc/self/fd/'+source,relative)
    }
  }
  walk('/proc/self/fd/'+pin(root,'/workspace'),'')
  return args
}

// Model-supplied commands use a separate PID, mount and network namespace.
// No login, host home, service socket or inherited host environment is present.
export async function script(root:string, dir:string, script:string, signal:AbortSignal, options:Options) {
  const fds:number[] = []
  try {
    const args = [
      ...baseline, '--ro-bind','/usr/bin','/usr/bin','--symlink','usr/bin','/bin',
      '--ro-bind-try','/usr/share/poppler','/usr/share/poppler',
      '--ro-bind',sdk,'/sdk', ...workspace(root,join(dir,'empty'),fds),
      '--bind',join(dir,'scratch'),'/scratch','--setenv','HOME','/scratch',
      '--setenv','PATH','/runtime:/usr/bin','--chdir','/workspace','--remount-ro','/',
      '--','/usr/bin/prlimit','--cpu=30','--nofile=1024','--nproc=1024','--fsize=268435456','--',
      '/bin/bash','--noprofile','--norc','-s'
    ]
    return await new Promise<{code:number,stdout:string,stderr:string}>((resolve,reject) => {
      const child = spawn(options.offline?.bwrap ?? '/usr/bin/bwrap',args,{
        env:{},signal,timeout:30_000,killSignal:'SIGKILL',stdio:['pipe','pipe','pipe',...fds]
      })
      let failed = false
      const capture = (stream:Readable) => {
        const parts:Buffer[] = []
        let length = 0
        stream.on('data',(part:Buffer) => {
          length += part.length
          if (length > 512*1024) { failed = true; child.kill('SIGKILL') }
          else parts.push(part)
        })
        return () => Buffer.concat(parts).toString()
      }
      const stdout = capture(child.stdout!), stderr = capture(child.stderr!)
      child.on('error',() => { failed = true })
      child.on('close',code => {
        if (failed || code === null || stderr().startsWith('bwrap:')) reject(Error())
        else resolve({code,stdout:stdout(),stderr:stderr()})
      })
      child.stdin!.on('error',() => {})
      child.stdin!.end(script)
    })
  } catch { throw new Disconnected(isolation + ' Scripts are limited to 30 seconds and 512 KiB of output.') }
  finally { for (const fd of fds) closeSync(fd) }
}
