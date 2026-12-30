import { uploadPcParts } from './store-artifacts.mjs'
import { resolve } from 'node:path'
import { homedir } from 'node:os'
import { prepareArtifact, permittedPath, uploadArtifact, unlinkedPath } from './artifacts.mjs'
import { rm, lstat } from 'node:fs/promises'
import { CredentialStore } from './credentials.mjs'
import { BridgeAuth, ISSUER } from './oauth.mjs'
import { connectRemote, serve } from './bridge.mjs'
import {downloadGameSource} from './source.mjs'
import {createGameProject,inspectGameProject,checkGameBuild,buildHtmlGame,startGamePreview,bindGameProject} from './game-dev.mjs'
import {preparePcGameSetup} from './pc-game.mjs'
import {getLocalGameSdkDocs,planGameSdkIntegration,installGameSdk} from './game-integration.mjs'

export async function main(argv=process.argv.slice(2)) {
  if(Number(process.versions.node.split('.')[0])<22)throw Error('node_22_required')
  const command=argv.shift(),options={roots:[],profile:'default'},positional=[]
  for(let i=0;i<argv.length;i++){
    const item=argv[i]
    if(item==='--allow-root'){if(!argv[i+1])throw Error('allowed_game_directory_required');options.roots.push(resolve(argv[++i]))}
    else if(item==='--profile'){options.profile=argv[++i]}
    else if(item==='--purpose'){options.purpose=argv[++i]}
    else if(item==='--no-open'){options.noOpen=true}
    else if(['--engine','--title','--port','--sdk-directory','--sdk-version'].includes(item)){if(!argv[i+1])throw Error('missing_option_value');options[item==='--sdk-directory'?'sdkDirectory':item==='--sdk-version'?'sdkVersion':item.slice(2)]=argv[++i]}
    else if(item.startsWith('--'))throw Error('unknown_option')
    else positional.push(item)
  }
  const directory=resolve(process.env.LOCALAPPDATA??process.env.XDG_CONFIG_HOME??resolve(homedir(),'.config'),'totop-agent')
  const credentials=new CredentialStore(directory,options.profile),auth=new BridgeAuth(credentials)
  const outputDirectory=resolve(directory,'artifacts',options.profile)
  const clearArtifacts=async()=>{try{await unlinkedPath(outputDirectory);await rm(outputDirectory,{recursive:true,force:true})}catch(error){if(error.code!=='ENOENT')throw error}}
  const print=value=>process.stdout.write(JSON.stringify(value)+'\n')
  if(command==='pc-setup'){
    if(argv.length!==3 || positional.length!==3)throw Error('invalid_local_arguments')
    const [clientId,gameId,version]=positional
    return print(preparePcGameSetup({clientId,gameId,version}))
  }
  if(command==='sdk-docs')return print(await getLocalGameSdkDocs({page:positional[0],engine:options.engine}))
  if(command==='plan')return print(await planGameSdkIntegration({path:positional[0],roots:options.roots}))
  if(command==='integrate')return print(await installGameSdk({path:positional[0],roots:options.roots,sdkDirectory:options.sdkDirectory,sdkVersion:options.sdkVersion}))
  if(command==='init')return print(await createGameProject({destination:positional[0],roots:options.roots,engine:options.engine,sdkVersion:options.sdkVersion,title:options.title}))
  if(command==='inspect')return print(await inspectGameProject({path:positional[0],roots:options.roots}))
  if(command==='bind')return print(await bindGameProject({path:positional[0],gameId:positional[1],roots:options.roots}))
  if(command==='check')return print(await checkGameBuild({path:positional[0],roots:options.roots}))
  if(command==='build')return print(await buildHtmlGame({path:positional[0],roots:options.roots}))
  if(command==='dev'){
    const preview=await startGamePreview({path:positional[0],roots:options.roots,port:options.port===undefined?0:Number(options.port)})
    print({status:'running',url:preview.url,environment:'local',sdkVersion:preview.diagnostics().sdkVersion})
    process.once('SIGINT',()=>void preview.close());process.once('SIGTERM',()=>void preview.close());return
  }
  if(command==='prepare')return print(await prepareArtifact({path:positional[0],purpose:options.purpose??'game',roots:options.roots,outputDirectory}))
  if(command==='download-source'){
    const remote=await connectRemote(auth)
    try{return print(await downloadGameSource({remote,auth,gameId:positional[0],releaseId:positional[1],destination:positional[2],roots:options.roots}))}finally{await remote.close()}
  }
  const uploadPath=async file=>{
    const generated=await lstat(outputDirectory).then(()=>[outputDirectory],error=>{if(error.code==='ENOENT')return [];throw error})
    return permittedPath(file,[...options.roots,...generated])
  }
  if(command==='upload-pc'){
    const [file,gameId,buildId,first='1']=positional
    if(!file||!gameId||!buildId||!/^\d{1,4}$/.test(first)||Number(first)<1)throw Error('invalid_local_arguments')
    const path=await uploadPath(file)
    const remote=await connectRemote(auth),cache={}
    try{
      let firstPart=Number(first)
      while(firstPart){
        const response=await remote.callTool({name:'get_pc_upload_parts',arguments:{gameId,buildId,firstPart,count:16}})
        if(response.isError)throw Error('remote_tool_failed')
        const receipt=response.structuredContent??JSON.parse(response.content[0].text)
        if(receipt.gameId!==gameId||receipt.buildId!==buildId||receipt.parts?.[0]?.number!==firstPart)throw Error('invalid_upload_receipt')
        const progress=await uploadPcParts(path,receipt,{cache})
        print(progress)
        firstPart=progress.nextPart
      }
    }finally{await remote.close()}
    return
  }
  if(command==='upload'){
    const path=await uploadPath(positional[0])
    const chunks=[];let size=0
    for await(const chunk of process.stdin){size+=chunk.length;if(size>32768)throw Error('receipt_too_large');chunks.push(chunk)}
    return print(await uploadArtifact(path,JSON.parse(Buffer.concat(chunks).toString('utf8'))))
  }
  if(command==='login'){await clearArtifacts();await auth.login({openBrowser:!options.noOpen});return print({status:'connected',profile:options.profile})}
  if(command==='logout'){
    const tokens=await auth.tokens();let revoked=!tokens
    if(tokens){try{const response=await fetch(ISSUER+'/oauth/revoke',{method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:'mcp:totop-bridge',token:tokens.refresh_token??tokens.access_token,token_type_hint:tokens.refresh_token?'refresh_token':'access_token'}),signal:AbortSignal.timeout(10000)});revoked=response.ok}catch{}}
    await credentials.clear()
    // Only our private profile's generated files, never a user game directory.
    await clearArtifacts()
    return print({status:'signed_out',remoteRevoked:revoked,next:revoked?null:'Revoke the connection in https://creator.totop.ai/agents'})
  }
  if(command==='status'){
    if(!await auth.tokens())return print({status:'signed_out',profile:options.profile})
    const client=await connectRemote(auth);try{const response=await client.callTool({name:'get_account',arguments:{}});if(response.isError)throw Error('account_unavailable');const data=JSON.parse(response.content.find(x=>x.type==='text').text);print({status:'connected',profile:options.profile,accountId:data.accountId,creatorReady:data.creatorReady})}finally{await client.close()}return
  }
  if(command==='serve'||command==='serve-local'){if(!options.roots.length)throw Error('allowed_game_directory_required');return serve({auth,roots:options.roots,outputDirectory,localOnly:command==='serve-local'})}
  if(command==='--version'||command==='version')return print({helper:'0.4.0',plugins:'0.6.0'})
  process.stderr.write('ToTop Agent 0.4.0 (Node 22+)\nCommands: sdk-docs overview|integration|capabilities|checklist|unity|godot|payments|pc; pc-setup CLIENT_ID GAME_UUID VERSION; plan PROJECT; integrate PROJECT [--sdk-directory RELATIVE_DIRECTORY]; bind PROJECT GAME_ID; init NEW_DIRECTORY --engine html5|unity|godot --allow-root PARENT; inspect PROJECT; build PROJECT; dev EXPORT; check EXPORT (all require --allow-root); serve-local --allow-root GAME_DIR; prepare DIRECTORY --allow-root GAME_DIR [--purpose game|cover|source|pc|media]; download-source GAME_ID RELEASE_ID NEW_DIRECTORY --allow-root APPROVED_PARENT; upload FILE < private-receipt.json; upload-pc FILE GAME_UUID BUILD_UUID [FIRST_PART] --allow-root GAME_DIR; login; logout; status; serve --allow-root GAME_DIR. Optional: --profile NAME.\n')
}
