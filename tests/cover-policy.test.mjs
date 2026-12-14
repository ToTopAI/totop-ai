import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectCover, CoverError } from '../shared/cover.mjs'
import { mkdtemp, realpath, writeFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { prepareArtifact } from '../shared/artifacts.mjs'

function header(w,h){
  const bytes=Buffer.alloc(33)
  bytes.write('89504e470d0a1a0a0000000d49484452',0,'hex')
  bytes.writeUInt32BE(w,16);bytes.writeUInt32BE(h,20)
  return bytes
}
test('cover header checks oriented dimensions, ratio tolerance and platform limits',()=>{
  for(const [w,h] of [[1280,720],[1920,1080],[1671,941],[1616,900],[1584,900]])
    assert.deepEqual(inspectCover(header(w,h)),{width:w,height:h})
  for(const [w,h] of [[1254,1254],[966,1628],[1200,675],[1617,900],[1583,900],[7680,4320]])
    assert.throws(()=>inspectCover(header(w,h)),CoverError)
})
test('bad cover never gets a frozen artifact and errors contain no path',async t=>{
  const root=await mkdtemp(join(await realpath(tmpdir()),'cover-preflight-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const path=join(root,'secret.png'),outputDirectory=join(root,'output')
  await writeFile(path,header(1024,1024))
  await assert.rejects(prepareArtifact({path,roots:[root],outputDirectory,purpose:'cover'}),err=>
    err instanceof CoverError && err.hint.includes('1024x1024') && !err.hint.includes('secret'))
  assert.deepEqual(await readdir(outputDirectory),[])
})
