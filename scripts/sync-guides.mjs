import { agentClients,clientNames,clientGuides,bridgeConfig,agentCopy } from '../shared/client-guides.mjs'
import { surfaceCopy } from '../shared/surface-copy.mjs'
import { consentCopy } from '../shared/consent-copy.mjs'
import { agentFirstCopy } from '../shared/agent-first-copy.mjs'
import { cursorInstallCopy } from '../shared/cursor-install-copy.mjs'
import { copyFile,mkdir,writeFile,readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
const root=resolve(import.meta.dirname,'../..')
const {version,helperVersion}=JSON.parse(await readFile(resolve(import.meta.dirname,'../distribution.json'),'utf8'))
const base='https://github.com/ToTopAI/totop-ai/releases/download/v'+version+'/'
const agentRelease={version,helperVersion,helper:base+'totop-agent-'+helperVersion+'.zip',checksums:base+'SHA256SUMS'}
const data={agentRelease,agentClients,clientNames,clientGuides,bridgeConfig,agentCopy,surfaceCopy,agentFirstCopy,cursorInstallCopy}
const dir=resolve(root,'totop-ai-website/src/agents')
await mkdir(dir,{recursive:true})
await copyFile(resolve(import.meta.dirname,'../adapters/desktop/assets/totop-icon.png'),resolve(dir,'totop-ai.png'))
await writeFile(resolve(dir,'guides.ts'),'// Generated from ToTopAI/totop-ai shared/client-guides.mjs. Do not edit copies.\n'+Object.entries(data).map(([key,value])=>`export const ${key} = ${JSON.stringify(value,null,2)} as const\n`).join('\n'))
if (!process.argv.includes('--website-only')) await writeFile(resolve(root,'totop-platform/src/oidc/agent-consent-copy.ts'),'// Generated from ToTopAI/totop-ai shared/consent-copy.mjs.\nexport const consentCopy = '+JSON.stringify(consentCopy,null,2)+' as const\n')
