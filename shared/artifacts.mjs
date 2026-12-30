import { freezeStoreFile, mediaTarget, uploadPcParts } from './store-artifacts.mjs'
import { inspectCover } from './cover.mjs'
import { inside, same, permittedPath, readStable, unlinkedPath, openStable, signedTarget, sendPut } from './artifact-io.mjs'
export { permittedPath, readStable, unlinkedPath, stableChunks, sendPut } from './artifact-io.mjs'
import { lstat, open, readdir, mkdir, unlink } from 'node:fs/promises'
import { resolve, relative, extname } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { Zip, ZipDeflate } from 'fflate'

export const ZIP_LIMIT=100*1024*1024, COVER_LIMIT=10*1024*1024
// Runtime limits match the server. Source archives retain the stricter ZIP_LIMIT.
export const GAME_ZIP_LIMIT=800*1024*1024, GAME_FILE_LIMIT=20000
const forbidden=new Set(['.git','.hg','.svn','node_modules','.ssh','.aws','.npmrc','.pypirc','credentials','id_rsa','id_ed25519'])
const allowed=new Set('.html .htm .js .mjs .css .json .wasm .data .bin .unityweb .pck .gz .br .png .jpg .jpeg .webp .gif .svg .ico .avif .ktx .ktx2 .basis .mp3 .ogg .wav .m4a .mp4 .webm .woff .woff2 .ttf .otf .glb .gltf .obj .mtl .txt .xml'.split(' '))
export const runtimeFileSupported=name=>allowed.has(extname(name).toLowerCase())
const secret=/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:AKIA|ASIA)[A-Z0-9]{16}|\bsk-[A-Za-z0-9_-]{32,}/
function contentType(data) {
  if(data.length>24&&data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&data.subarray(12,16).toString()==='IHDR')return 'image/png'
  if(data.length>4&&data[0]===255&&data[1]===216&&data.at(-2)===255&&data.at(-1)===217)return 'image/jpeg'
  if(data.length>20&&data.subarray(0,4).toString()==='RIFF'&&data.subarray(8,12).toString()==='WEBP'&&data.readUInt32LE(4)+8===data.length)return 'image/webp'
  throw Error('unsupported_cover_format')
}
function runtimeLimits(limits={}) {
  const cap=(value,max)=>{if(value===undefined)return max;if(!Number.isSafeInteger(value)||value<1)throw Error('invalid_runtime_limits');return Math.min(value,max)}
  return {maxZipBytes:cap(limits.maxZipBytes,GAME_ZIP_LIMIT),maxUnpackedBytes:cap(limits.maxUnpackedBytes,GAME_ZIP_LIMIT),maxFiles:cap(limits.maxFiles,GAME_FILE_LIMIT)}
}
async function inventory(root,limits) {
  const files=[];let total=0
  async function walk(dir){for(const item of (await readdir(dir)).sort()){
    const path=resolve(dir,item),name=relative(root,path).replaceAll('\\','/'),info=await lstat(path)
    if(info.isSymbolicLink()||!inside(root,path))throw Error('linked_path_forbidden')
    if(name.split('/').some(x=>forbidden.has(x.toLowerCase())||x.toLowerCase().startsWith('.env'))||/[\x00-\x1f\x7f\\]/.test(item))throw Error('sensitive_or_unsafe_build_file')
    if(info.isDirectory()){await walk(path);continue}
    if(!info.isFile()||!runtimeFileSupported(path))throw Error('unsupported_build_file')
    total+=info.size;if(info.size>limits.maxUnpackedBytes||total>limits.maxUnpackedBytes||files.length>=limits.maxFiles)throw Error('build_limit_exceeded')
    files.push({path,name,info})
  }}await walk(root);return files
}
async function prepareRuntime(source,destination,limits) {
  const files=await inventory(source,limits)
  if(!files.some(x=>x.name==='index.html'))throw Error('root_index_html_required')
  const output=await open(destination,'wx',0o600),hash=createHash('sha256')
  let bytes=0,chunks=[]
  const zip=new Zip((error,chunk)=>{
    if(error)throw error
    bytes+=chunk.length;if(bytes>limits.maxZipBytes)throw Error('zip_upload_limit_exceeded')
    chunks.push(Buffer.from(chunk))
  })
  const drain=async()=>{for(const chunk of chunks){hash.update(chunk);await output.writeFile(chunk)}chunks=[]}
  try{
    for(const file of files){
      const input=await openStable(file.path,limits.maxUnpackedBytes,file.info,true)
      try{
        const entry=new ZipDeflate(file.name,{level:6,mtime:new Date('2020-01-01T00:00:00Z')});zip.add(entry)
        let overlap=''
        for await(const chunk of input.handle.createReadStream({autoClose:false,highWaterMark:64*1024})){
          const text=overlap+chunk.toString('latin1')
          if(secret.test(text))throw Error('possible_secret_in_build')
          overlap=text.slice(-512);entry.push(chunk);await drain()
        }
        await input.check();entry.push(new Uint8Array(),true);await drain()
      }finally{await input.handle.close()}
    }
    const after=await inventory(source,limits)
    if(after.length!==files.length||after.some((x,i)=>x.name!==files[i].name||!same(x.info,files[i].info)))throw Error('build_changed')
    zip.end();await drain()
    return {sha256:hash.digest('hex'),bytes,files:files.length}
  }catch(error){await output.close();await unlink(destination).catch(()=>{});throw error}
  finally{await output.close()}
}
export async function prepareArtifact({path,purpose,roots,outputDirectory,limits}) {
  const source=await permittedPath(path,roots)
  if(inside(source,resolve(outputDirectory)))throw Error('output_inside_build')
  await mkdir(outputDirectory,{recursive:true,mode:0o700});await unlinkedPath(outputDirectory)
  const artifactHandle=randomUUID()
  if(purpose==='pc'||purpose==='media')return freezeStoreFile(source,outputDirectory,artifactHandle,purpose)
  let data,type,count,excluded,dimensions
  if(purpose==='game'){
    if(!(await lstat(source)).isDirectory())throw Error('game_build_directory_required')
    const destination=resolve(outputDirectory,artifactHandle+'.zip')
    return {artifactHandle,path:destination,...await prepareRuntime(source,destination,runtimeLimits(limits)),contentType:'application/zip',purpose}
  }else if(purpose==='source'){
    if(!(await lstat(source)).isDirectory())throw Error('source_directory_required')
    const prepared=await (await import('./source.mjs')).prepareSourceDirectory(source)
    data=prepared.data;count=prepared.files;excluded=prepared.excluded;type='application/zip'
  }else if(purpose==='cover'){data=await readStable(source,COVER_LIMIT);type=contentType(data);dimensions=inspectCover(data)}else throw Error('invalid_artifact_purpose')
  const destination=resolve(outputDirectory,artifactHandle+(type==='application/zip'?'.zip':type==='image/png'?'.png':type==='image/jpeg'?'.jpg':'.webp'))
  const handle=await open(destination,'wx',0o600);try{await handle.writeFile(data)}finally{await handle.close()}
  return {artifactHandle,path:destination,sha256:createHash('sha256').update(data).digest('hex'),bytes:data.length,contentType:type,purpose,...dimensions,...(count?{files:count}:{}),...(excluded?{excluded}:{})}
}
export function validateReceipt(receipt) {
  if(!receipt||receipt.method!=='PUT'||typeof receipt.uploadUrl!=='string')throw Error('invalid_upload_receipt')
  if(receipt.assetId)return mediaTarget(receipt)
  const {url,path}=signedTarget(receipt.uploadUrl)
  if(!/^\/(?:packages\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/game\.zip|game-sources\/v1\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/source\.zip|release-media\/v1\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/source\.(?:png|jpg|webp))$/.test(path))throw Error('untrusted_upload_target')
  const type=receipt.headers?.['Content-Type']
  if(!['application/zip','image/png','image/jpeg','image/webp'].includes(type)||JSON.stringify(Object.keys(receipt.headers).sort())!==JSON.stringify(['Content-Type','If-None-Match'])||receipt.headers['If-None-Match']!=='*')throw Error('unexpected_upload_headers')
  const game=path.startsWith('/packages/'),source=path.startsWith('/game-sources/')
  if((game||source)!==(type==='application/zip'))throw Error('unexpected_upload_headers')
  const limit=game?GAME_ZIP_LIMIT:source?ZIP_LIMIT:COVER_LIMIT
  if(!/^[a-f0-9]{64}$/.test(receipt.sha256)||!Number.isSafeInteger(receipt.bytes)||receipt.bytes<1||receipt.bytes>limit)throw Error('invalid_artifact_identity')
  return url
}
export async function uploadArtifact(path,receipt,{signal,send=sendPut}={}) {
  signal?.throwIfAborted()
  if(receipt?.buildId)return uploadPcParts(path,receipt,{signal,send})
  const next=receipt.assetId?'complete_media_upload':'complete_upload'
  const url=validateReceipt(receipt),input=await openStable(path,receipt.bytes)
  let stream
  try{
    const hash=createHash('sha256');let bytes=0
    for await(const chunk of input.handle.createReadStream({autoClose:false,highWaterMark:64*1024})){signal?.throwIfAborted();bytes+=chunk.length;hash.update(chunk)}
    await input.check()
    if(bytes!==receipt.bytes||hash.digest('hex')!==receipt.sha256)throw Error('artifact_identity_mismatch')
    stream=input.handle.createReadStream({autoClose:false,start:0,end:receipt.bytes-1,highWaterMark:64*1024})
    const status=await send(url,stream,{...receipt.headers,'Content-Length':String(receipt.bytes)},signal)
    try{await input.check()}catch{throw Error('upload_unconfirmed_query_status')}
    if(status===412)return {status:'object_exists',next}
    if(![200,201,204].includes(status))throw Error('upload_unconfirmed_query_status')
    return {status:'uploaded',bytes:receipt.bytes,sha256:receipt.sha256,next}
  }finally{stream?.destroy();await input.handle.close()}
}
