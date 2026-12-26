import assert from 'node:assert/strict'
import { linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { githubConnection, githubUrl } from '../server/github.ts'

const entry = `[mcp_servers.github]
url = "https://api.githubcopilot.com/mcp/readonly"
bearer_token_env_var = "MY_GITHUB_TOKEN"
`
const env = {MY_GITHUB_TOKEN:'fictional-secret',UNRELATED:'private'}

function profile(t:TestContext) {
  const dir = mkdtempSync('/tmp/space-github-')
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const root = join(dir,'notes'), home = join(dir,'codex'), file = join(home,'config.toml')
  mkdirSync(root)
  mkdirSync(home)
  const read = (config:string|Buffer, variables:NodeJS.ProcessEnv=env) => {
    writeFileSync(file,config)
    return githubConnection(home,root,variables)
  }
  return {root,home,file,read}
}

test('only the enabled user GitHub entry and permitted repository reads pass through',t => {
  const {read,root,home,file} = profile(t)
  mkdirSync(join(root,'.codex'))
  writeFileSync(join(root,'.codex/config.toml'),entry)
  assert.equal(githubConnection(home,root,env),undefined)
  const connection = read(`[mcp_servers.local]
command = 'not-executed'
[profiles.mine.mcp_servers.github]
url = 'https://other.invalid'
${entry}
enabled = true
`)
  assert.ok(connection)
  assert.equal(connection.token,env.MY_GITHUB_TOKEN)
  for (const tool of ['get_file_contents','list_commits','get_commit','search_repositories','search_code','list_branches'])
    assert.ok(connection.tools.includes(tool))
  assert.deepEqual(read(entry+`enabled_tools = [
  'list_commits', 'get_commit', 'create_issue', 'push_files',
]
disabled_tools = ['list_commits']`),{token:env.MY_GITHUB_TOKEN,tools:['get_commit']})
  assert.equal(read(entry+'enabled = false'),undefined)
  unlinkSync(file)
  assert.equal(githubConnection(home,root,env),undefined)
})

test('missing credentials, malformed data and unsupported GitHub settings leave the connection off',t => {
  const {read} = profile(t)
  for (const token of [undefined,'','two words','line\nbreak','bad\0value','x'.repeat(4097)])
    assert.equal(read(entry,{MY_GITHUB_TOKEN:token}),undefined)
  for (const config of [
    '[[invalid','[mcp_servers]',entry+entry,entry+'enabled = "true"',
    entry.replace(githubUrl,'https://api.githubcopilot.com/mcp/'),
    entry.replace(githubUrl,'https://api.githubcopilot.com.evil.invalid/mcp/readonly'),
    entry.replace(githubUrl,githubUrl+'?redirect=other'),entry.replace('MY_GITHUB_TOKEN','bad-name'),
    entry+'command = "other"',entry+'http_headers = { Authorization = "other" }',
    entry+'[mcp_servers.github.tools.get_commit]\napproval_mode = "prompt"',
    entry+'enabled_tools = []',entry+'disabled_tools = "list_commits"',
    entry+'enabled_tools = ["push_files"]',entry+'enabled_tools = ["get_commit"]\ndisabled_tools = ["get_commit"]',
    entry+'#'+'x'.repeat(1024*1024),Buffer.concat([Buffer.from(entry+'#'),Buffer.from([255])])
  ]) assert.equal(read(config),undefined)
})

test('a workspace, symlink, hard link or non-file cannot provide the Codex connection',t => {
  const {home,root,file} = profile(t)
  const workspaceConfig = join(root,'config.toml')
  writeFileSync(workspaceConfig,entry)
  assert.equal(githubConnection(root,root,env),undefined)
  symlinkSync(workspaceConfig,file)
  assert.equal(githubConnection(home,root,env),undefined)
  unlinkSync(file)
  linkSync(workspaceConfig,file)
  assert.equal(githubConnection(home,root,env),undefined)
  unlinkSync(file)
  mkdirSync(file)
  assert.equal(githubConnection(home,root,env),undefined)
  const alias = join(home,'alias')
  symlinkSync(root,alias)
  assert.equal(githubConnection(alias,root,env),undefined)
})
