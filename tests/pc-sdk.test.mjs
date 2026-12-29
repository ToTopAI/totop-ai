import test from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { serve } from '../shared/bridge.mjs'
import { preparePcGameSetup } from '../shared/pc-game.mjs'
import { getLocalGameSdkDocs } from '../shared/game-integration.mjs'

const data={clientId:'app:demo',gameId:'11111111-1111-4111-8111-111111111111',version:'1.2.0-r3'}
test('PC setup accepts public build metadata only',()=>{
 const result=preparePcGameSetup(data)
 assert.equal(result.setup,[data.clientId,data.gameId,data.version].join('/'))
 assert.equal(result.status,'parameters_only')
 assert.equal(result.sdk.onlineAtLaunch,true)
 for(const bad of [{clientId:'demo'},{clientId:'app:../app'},{clientId:'app:a-'},{gameId:'bad'},{version:'1/2'},{version:'x'.repeat(64)},{version:['v1']},{paid:true},{token:'ignored'},{issuer:'https://example.org'}])
   assert.throws(()=>preparePcGameSetup({...data,...bad}),/invalid_local_arguments/)
})
test('PC docs and setup run via local MCP without credentials or file access', async()=>{
 const [c,s]=InMemoryTransport.createLinkedPair()
 const bridge=await serve({roots:[],localOnly:true,transport:s,auth:{tokens(){throw Error('unexpected_login')}}})
 const client=new Client({name:'pc-sdk-test',version:'1'})
 try{
   await client.connect(c)
   const tools=(await client.listTools()).tools
   const setup=tools.find(t=>t.name==='prepare_pc_game_setup')
   assert.equal(setup.annotations.readOnlyHint,true)
   assert.deepEqual(setup.inputSchema.required,['clientId','gameId','version'])
   const read=async (name,args)=>JSON.parse((await client.callTool({name,arguments:args})).content[0].text)
   const guide=await read('get_local_game_sdk_docs',{page:'pc'})
   assert.equal(guide.family,'pc')
   assert.match(guide.content,/ToTopPCGate/)
   assert.equal(guide.mcpUploadSupported,false)
   assert.equal(guide.credentialsRequired,false)
   assert.equal((await read('prepare_pc_game_setup',data)).setup,preparePcGameSetup(data).setup)
   assert.equal((await getLocalGameSdkDocs({page:'payments'})).version,'1.2.0')
 }finally{await client.close();await bridge.close()}
})
