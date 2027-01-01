import { spawn, type ChildProcessByStdio } from 'node:child_process'
import { accessSync, closeSync, constants, fstatSync, lstatSync, openSync, realpathSync, readdirSync } from 'node:fs'
import type { Readable, Writable } from 'node:stream'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { incoming } from '../shared/incoming.ts'
import { githubConnection, githubUrl } from './github.ts'

export class Disconnected extends Error { override name = 'Disconnected' }
export const isolation = 'Codex isolation failed. Install bubblewrap and enable Linux user namespaces.'
export const login = 'Sign in with ChatGPT using codex login --device-auth in the VM. Use file credential storage and reconnect.'
const cli = 'Install the native Codex CLI 0.177.1 on PATH in the VM and reconnect.'
export type Options = {
  // Protocol tests run entirely offline with a disposable login directory.
  offline?: {home:string, executable?:string, bwrap?:string, provider?:string, githubEnv?:NodeJS.ProcessEnv}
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
  'shell_tool','unified_exec','plugins','hooks','apps',
  'browser_use','computer_use','workspace_dependencies','shell_snapshot',
  'skill_mcp_dependency_install'
]
const enabled = ['view_image','image_generation','multi_agent','multi_agent_v2']
export const privateNames = ['space','run_script','exec_command','write_stdin','prepare_image']
const inside = (parent:string, path:string) => path === parent || path.startsWith(parent + '/')

// Construct the CLI configuration from trusted constants and the selected
// read tools. Never forward a user-supplied command, header or endpoint.
function githubServer(tools:string[]) {
  return 'mcp_servers.github={url="'+githubUrl+'",bearer_token_env_var="SPACE_GITHUB_TOKEN",'+
    'required=false,startup_timeout_sec=5,omit_tools_from=["deferred","code_mode"],enabled_tools='+JSON.stringify(tools)+
    ',tools={'+tools.map(name=>name+'={approval_mode="approve"}').join(',')+'}}'
}

// The networked runtime has no workspace, shell, user config, browser
// profile or inherited environment. Only attempts need GitHub credentials.
export function appServer(root:string, socket:string, options:Options, includeGitHub=false) {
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
    // Code Mode runs in a sibling executable from the same CLI installation.
    // A standalone CLI can still use the direct tools without this optional host.
    const host = join(dirname(binary),'codex-code-mode-host')
    const hasHost = lstatSync(host,{throwIfNoEntry:false})?.isFile()
    if (hasHost) {
      if (inside(folder,realpathSync(host))) throw Error()
      accessSync(host,constants.X_OK)
    }
    const file = lstatSync(auth,{throwIfNoEntry:false})
    if (file && (offline?.provider || !file.isFile() || file.nlink !== 1 || inside(folder,realpathSync(auth)))) throw Error()
    const github = includeGitHub && githubConnection(home,folder,offline ? offline.githubEnv ?? {} : process.env)
    const args = [
      ...baseline, ...(offline ? [] : ['--share-net']),
      ...(github ? ['--args','3'] : []),
      '--ro-bind','/etc/ssl/certs/ca-certificates.crt','/etc/ssl/certs/ca-certificates.crt',
      '--ro-bind','/etc/resolv.conf','/etc/resolv.conf',
      '--ro-bind',binary,'/runtime/codex','--ro-bind',bridge,'/runtime/mcp.mjs',
      ...(hasHost ? ['--ro-bind',host,'/runtime/codex-code-mode-host'] : []),
      '--ro-bind',socket,'/runtime/space.sock',
      '--tmpfs','/home','--dir','/home/codex',
      ...(file ? ['--ro-bind',auth,'/home/codex/auth.json'] : []),
      '--setenv','HOME','/home','--setenv','CODEX_HOME','/home/codex','--setenv','PATH','/runtime',
      '--dir','/space','--chdir','/space',
      '--ro-bind',join(dirname(socket),'images'),'/space/images',
      ...(offline?.provider ? ['--ro-bind',offline.provider,'/runtime/provider.mjs'] : []),
      '--remount-ro','/','--',
      ...(offline?.provider ? ['/runtime/node','/runtime/provider.mjs'] : []),
      '/runtime/codex','app-server','--stdio','--strict-config',
      ...disabled.flatMap(key => ['--disable',key]),
      ...enabled.flatMap(key => ['--enable',key]),
      ...['code_mode','code_mode_only'].flatMap(key => [hasHost ? '--enable' : '--disable',key]),
      '-c','agents.max_threads=3','-c','agents.max_depth=1',
      '-c','forced_login_method="chatgpt"','-c','cli_auth_credentials_store="file"',
      '-c','web_search="live"','-c','projects."/space".trust_level="trusted"',
      ...(github ? ['-c',githubServer(github.tools)] : []),
      // Keep these direct so each call reaches the attempt checks.
      '-c','mcp_servers.space={command="/runtime/node",args=["/runtime/mcp.mjs"],tool_timeout_sec=3600,'+
        'required=true,omit_tools_from=["deferred","code_mode"],enabled_tools='+JSON.stringify(privateNames)+
        ',tools={'+privateNames.map(name=>name+'={approval_mode="approve"}').join(',')+'}}'
    ]
    const bwrap = offline?.bwrap ?? '/usr/bin/bwrap'
    if (!github) return {child:spawn(bwrap,args,{env:{},stdio:['pipe','pipe','ignore']}),githubEnabled:false}
    // Bubblewrap reads NUL-separated options from this pipe. Neither its
    // command line nor Codex's contains the secret or its original name.
    const child = spawn(bwrap,args,{env:{},stdio:['pipe','pipe','ignore','pipe']}) as ChildProcessByStdio<Writable,Readable,null>
    const secret = child.stdio[3] as Writable
    secret.on('error',() => child.kill('SIGKILL'))
    secret.end('--setenv\0SPACE_GITHUB_TOKEN\0'+github.token+'\0')
    return {child,githubEnabled:true}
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
    let names:string[]
    try {
      if (incoming(path)) accessSync(folder,constants.R_OK|constants.X_OK)
      names = readdirSync(folder)
    } catch (error) {
      // An execute-only directory can still expose known filenames. Cover
      // the entire subtree when we cannot inspect it for protected entries.
      if (!incoming(path) || !(error instanceof Error && 'code' in error &&
          (error.code === 'EACCES' || error.code === 'EPERM'))) throw error
      args.push('--ro-bind',empty,join('/workspace',path))
      return
    }
    for (const name of names) {
      const relative = join(path,name), from = join(folder,name), to = join('/workspace',relative)
      const entry = lstatSync(from)
      if (path === '.space' && /^(pending|chats|assignments|(?:tabs|settings)\.json)$/i.test(name)) continue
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
export function bash(root:string, dir:string, signal:AbortSignal, options:Options, command?:string) {
  const fds:number[] = []
  try {
    const args = [
      ...baseline, '--ro-bind','/usr/bin','/usr/bin','--symlink','usr/bin','/bin',
      '--ro-bind-try','/usr/share/poppler','/usr/share/poppler',
      '--ro-bind',sdk,'/sdk', ...workspace(root,join(dir,'empty'),fds),
      '--bind',join(dir,'scratch'),'/scratch','--setenv','HOME','/scratch',
      '--setenv','PATH','/runtime:/usr/bin','--chdir','/workspace',
      // Keep the command out of host process arguments and leave stdin for the terminal.
      ...(command === undefined ? [] : ['--file',String(fds.length+3),'/runtime/command']),
      '--remount-ro','/',
      '--','/usr/bin/prlimit','--cpu=30','--nofile=1024','--nproc=1024','--fsize=268435456','--',
      '/bin/bash','--noprofile','--norc',command === undefined ? '-s' : '/runtime/command'
    ]
    const child = spawn(options.offline?.bwrap ?? '/usr/bin/bwrap',args,{
      env:{},detached:true,
      stdio:['pipe','pipe','pipe',...fds,...(command === undefined ? [] : ['pipe' as const])]
    })
    let failure:string|undefined, code:number|null = null
    // Stop can arrive while bubblewrap is still setting up its death signal.
    // Terminate the dedicated process group, including any startup helper.
    const stop = () => {
      if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
      failure ??= 'The command was stopped.'
      try { process.kill(-child.pid,'SIGKILL') } catch { child.kill('SIGKILL') }
    }
    const timer = setTimeout(() => {
      failure = 'The command exceeded 30 seconds. Process smaller ranges and resume at the next offset.'
      stop()
    },30_000)
    if (signal.aborted) stop()
    else signal.addEventListener('abort',stop,{once:true})
    // Draining a running terminal never resets the byte limit. Keep incomplete
    // UTF-8 characters and any partial bubblewrap diagnostic until resolved.
    const capture = (stream:Readable, diagnostic=false) => {
      const decoder = new TextDecoder('utf-8',{ignoreBOM:true})
      let text = '', length = 0
      stream.on('data',(part:Buffer) => {
        length += part.length
        if (length > 512*1024) {
          failure = 'Command output exceeded 512 KiB. Return a summary or process smaller ranges.'
          stop()
        }
        else text += decoder.decode(part,{stream:true})
      })
      stream.on('end',() => { text += decoder.decode() })
      return () => {
        if (diagnostic && text.startsWith('bwrap:')) throw new Disconnected(isolation)
        if (diagnostic && code === null && 'bwrap:'.startsWith(text)) return ''
        const output = text
        text = ''
        return output
      }
    }
    const stdout = capture(child.stdout!), stderr = capture(child.stderr!,true)
    if (command !== undefined) {
      const source = child.stdio[fds.length+3] as NonNullable<typeof child.stdin>
      source.on('error',() => { failure ??= isolation })
      source.end(command)
    }
    child.stdin!.on('error',() => {})
    const done = new Promise<void>(resolve => {
      child.on('error',() => { failure ??= isolation })
      child.on('close',status => {
        clearTimeout(timer)
        signal.removeEventListener('abort',stop)
        code = status
        if (code === null) failure ??= 'The command ended unexpectedly. Check runtime resources and retry.'
        resolve()
      })
    })
    return {stdin:child.stdin!,stop,done,read() {
      if (failure) throw new Disconnected(failure)
      return {code,stdout:stdout(),stderr:stderr()}
    }}
  } catch { throw new Disconnected(isolation) }
  finally { for (const fd of fds) closeSync(fd) }
}

export async function script(root:string, dir:string, script:string, signal:AbortSignal, options:Options) {
  const task = bash(root,dir,signal,options)
  task.stdin.end(script)
  await task.done
  const {code,stdout,stderr} = task.read()
  if (code === null) throw new Disconnected(isolation)
  return {code,stdout,stderr}
}
