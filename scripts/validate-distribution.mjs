import assert from 'node:assert/strict'
import { readFile, lstat, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { imageSize } from 'image-size'
import {execFileSync} from 'node:child_process'
const root=resolve(import.meta.dirname,'..'),manifest=JSON.parse(await readFile(resolve(root,'distribution.json')))
assert.equal(manifest.version,JSON.parse(await readFile(resolve(root,'package.json'))).version);assert.equal(manifest.helperVersion,'0.4.0')
assert.deepEqual(JSON.parse(execFileSync(process.execPath,[resolve(root,'dist/totop-agent.mjs'),'--version'],{encoding:'utf8'})),{helper:manifest.helperVersion,plugins:manifest.version})
const expected=new Set(['.agents/plugins/marketplace.json','.claude-plugin/marketplace.json','.cursor-plugin/marketplace.json',
 'plugins/totop-ai/assets/logo.png','plugins/totop-ai/assets/composerIcon.svg','plugins/cursor/assets/logo.png',
 ...['totop-ai','claude-code','cursor'].flatMap(dir=>[`plugins/${dir}/${dir==='totop-ai'?'.codex':dir==='claude-code'?'.claude':'.cursor'}-plugin/plugin.json`,`plugins/${dir}/${dir==='cursor'?'mcp.json':'.mcp.json'}`,`plugins/${dir}/README.md`,`plugins/${dir}/skills/submit-game/SKILL.md`,`plugins/${dir}/skills/submit-game/scripts/totop-agent.mjs`]),
 ...['package_game.py','upload_game.py'].map(name=>'plugins/totop-ai/skills/submit-game/scripts/'+name),
 ...['package.json','index.mjs','totop-agent.mjs','cordis.patch.yml','WORKFLOW.md','README.md'].map(name=>'plugins/deepseek-harness/'+name)])
async function walk(directory){const paths=[];for(const entry of await readdir(resolve(root,directory),{withFileTypes:true})){assert.equal(entry.isSymbolicLink(),false);const path=directory+'/'+entry.name;paths.push(...entry.isDirectory()?await walk(path):[path])}return paths}
const assets=await walk('shared/game-assets')
for(const directory of ['totop-ai','claude-code','cursor']){
 expected.add(`plugins/${directory}/skills/develop-game/SKILL.md`)
 for(const asset of assets)expected.add(`plugins/${directory}/skills/submit-game/scripts/game-assets/${asset.slice('shared/game-assets/'.length)}`)
}
for(const asset of assets)expected.add(`plugins/deepseek-harness/game-assets/${asset.slice('shared/game-assets/'.length)}`)
assert.deepEqual(new Set(Object.keys(manifest.files)),expected,'Unexpected distribution inputs')
const actual=(await Promise.all(['plugins','.agents','.claude-plugin','.cursor-plugin'].map(walk))).flat()
assert.deepEqual(new Set(actual),expected,'Unexpected plugin files/hooks')
for(const [name,hash]of Object.entries(manifest.files)){
  assert.ok(!name.includes('..')&&!name.startsWith('/'))
  let part=root;for(const component of name.split('/')){part=resolve(part,component);assert.equal((await lstat(part)).isSymbolicLink(),false)}
  const data=await readFile(part);assert.equal(createHash('sha256').update(data).digest('hex'),hash,name)
  assert.equal(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:AKIA|ASIA)[A-Z0-9]{16}|\bsk-[A-Za-z0-9_-]{32,}/.test(data.toString()),false,'Possible credential')
}
const read=async path=>JSON.parse(await readFile(resolve(root,path),'utf8'))
assert.deepEqual(await read('plugins/totop-ai/.mcp.json'),{mcpServers:{'totop-developer':{type:'http',url:'https://api.totop.ai/mcp',oauth:{clientId:'codex:totop',callbackUrl:'http://127.0.0.1/callback'}}}})
const codex = (await read('plugins/totop-ai/.codex-plugin/plugin.json')).interface
assert.deepEqual(codex.defaultPrompt,['将当前游戏提交到 ToTop，审核通过后自动上架。'])
assert.equal(codex.logo, './assets/logo.png')
assert.equal(codex.composerIcon, './assets/composerIcon.svg')
assert.equal((await read('plugins/cursor/.cursor-plugin/plugin.json')).logo, 'assets/logo.png')
const logo = await readFile(resolve(root, 'adapters/desktop/assets/totop-icon.png'))
const { type, width, height } = imageSize(logo)
assert.deepEqual([type, width, height], ['png', 512, 512])
for (const plugin of ['totop-ai', 'cursor']) {
  assert.deepEqual(await readFile(resolve(root, 'plugins', plugin, 'assets/logo.png')), logo)
}
for(const [dir,type]of [['claude-code','claude'],['cursor','cursor']]){assert.equal((await read(`plugins/${dir}/.${type}-plugin/plugin.json`)).version,manifest.version);assert.ok(manifest.files[`plugins/${dir}/skills/submit-game/scripts/totop-agent.mjs`])}
assert.ok((await read('plugins/deepseek-harness/package.json')).dsh.bundle.patch)
console.log('Validated identities, self-contained helpers, schemas and distribution hashes')
