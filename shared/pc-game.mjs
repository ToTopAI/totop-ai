import {readFile} from 'node:fs/promises'

// Pure metadata only. No credentials, file changes, launcher overrides or entitlement.
export const pcSdk = Object.freeze({
  family: 'pc',
  version: '1.0.0',
  platform: 'windows-x64',
  channel: 'developer-preview',
  guide: 'https://totop.ai/developers/pc/',
  download: 'https://totop.ai/sdk/pc/v1.0.0/ToTopPC-Windows-x64.zip',
  sha256: '487b03fa2557a299173852406961785c7d071f1087950f863e1e867f86aaed60',
  checksums: 'https://totop.ai/sdk/pc/v1.0.0/SHA256SUMS',
  creatorUpload: 'https://totop.ai/me/studio?tab=works',
  mcpUploadSupported: true,
  checkServer: 'get_submission_requirements',
  onlineAtLaunch: true,
})
export const pcSetupSchema = {
  type:'object',
  additionalProperties:false,
  required:['clientId','gameId','version'],
  properties:{
    clientId:{type:'string',pattern:'^app:[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'},
    gameId:{type:'string',pattern:'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'},
    version:{type:'string',pattern:'^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$'},
  },
}
export function preparePcGameSetup(input) {
  if (!input || Object.keys(input).length !== 3 || !pcSetupSchema.required.every(key => {
    const value=input[key]
    return Object.hasOwn(input,key) && typeof value === 'string' && new RegExp(pcSetupSchema.properties[key].pattern).test(value)
  })) throw Error('invalid_local_arguments')
  const {clientId,gameId,version}=input
  return {
    sdk:pcSdk, clientId, gameId, version,
    setup:[clientId,gameId,version].join('/'),
    status:'parameters_only',
    next:'Check the binding and version in Creator Center. Paste Setup into ToTopPCGate or startup.gd and set Next Scene. UE5 uses the three individual values. This operation does not validate purchases or upload a build.',
  }
}
export async function getPcDocs() {
  const content=await readFile(new URL('./game-assets/pc-v1.0.0/agent.md',import.meta.url),'utf8')
  return {...pcSdk, page:'pc', content, credentialsRequired:false}
}
