import test from 'node:test'
import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { mkdtemp, rm, writeFile, readFile, truncate } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { prepareArtifact, uploadArtifact } from '../shared/artifacts.mjs'
import { pcTargets, uploadPcParts, mediaTarget } from '../shared/store-artifacts.mjs'
import { serve } from '../shared/bridge.mjs'

const gameId = randomUUID(),
  assetId = randomUUID(),
  buildId = randomUUID()
const chunkSize = 16 * 1024 ** 2
const signed = (path) =>
  'https://bucket.' +
  'a'.repeat(32) +
  '.r2.cloudflarestorage.com/' +
  path +
  '?X-Amz-Signature=' +
  'b'.repeat(64)
const hash = (data) => createHash('sha256').update(data).digest('hex')
const base = (data) => ({
  gameId,
  method: 'PUT',
  bytes: data.length,
  sha256: hash(data),
  expiresInSeconds: 900,
})
const media = (data) => ({
  ...base(data),
  assetId,
  headers: { 'Content-Type': 'video/mp4', 'If-None-Match': '*' },
  uploadUrl: signed('store-media/v1/live/' + assetId + '/source'),
})
function batch(data) {
  const url = signed('pc/sandbox/' + gameId + '/' + randomUUID())
  const parts = Array.from({ length: Math.ceil(data.length / chunkSize) }, (_, i) => ({
    number: i + 1,
    bytes: Math.min(chunkSize, data.length - i * chunkSize),
    uploadUrl: url + '&uploadId=private&partNumber=' + (i + 1),
  }))
  return { ...base(data), buildId, chunkSize, parts, nextPart: null }
}
async function fixture(t) {
  const root = await mkdtemp(resolve(realpathSync(tmpdir()), 'store-artifacts-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const opts = { roots: [root], outputDirectory: resolve(root, 'frozen') }
  return {
    root,
    opts,
    async prepare(name, data, purpose) {
      const path = resolve(root, name)
      await writeFile(path, data)
      return prepareArtifact({ ...opts, path, purpose })
    },
  }
}
test('PC uploads use the frozen bytes, exact ranges, short tail and resumable batches', async (t) => {
  const { root, prepare } = await fixture(t)
  const data = Buffer.alloc(chunkSize + 23, 3)
  data.write('MZ')
  data.write('last part', chunkSize)
  const file = await prepare('Game.exe', data, 'pc')
  assert.equal(file.sha256, hash(data))
  await writeFile(resolve(root, 'Game.exe'), 'changed')
  const receipt = batch(data),
    sent = [],
    cache = {}
  const send = async (url, stream, headers) => {
    const chunks = []
    for await (const b of stream) chunks.push(b)
    const bytes = Buffer.concat(chunks)
    assert.deepEqual(headers, { 'Content-Length': String(bytes.length) })
    assert.equal(url.searchParams.get('partNumber'), String(sent.length + 1))
    sent.push(bytes)
    return 200
  }
  const first = await uploadPcParts(
    file.path,
    { ...receipt, parts: receipt.parts.slice(0, 1), nextPart: 2 },
    { send, cache },
  )
  assert.equal(first.nextPart, 2)
  const last = await uploadPcParts(file.path, { ...receipt, parts: receipt.parts.slice(1) }, { send, cache })
  assert.equal(last.next, 'complete_pc_build')
  assert.deepEqual(Buffer.concat(sent), data)
  await uploadArtifact(file.path, receipt, {
    send: async (_url, stream) => {
      for await (const _ of stream) {
      }
      return 204
    },
  })
  await writeFile(file.path, Buffer.alloc(data.length))
  await assert.rejects(uploadPcParts(file.path, receipt, { send, cache }), /identity/)
  assert.equal(sent.length, 2)
})
test('store transfers reject cross-game paths, range confusion, invalid files and oversized video', async (t) => {
  const { root, opts, prepare } = await fixture(t)
  const pc = batch(Buffer.from('MZfixture'))
  assert.throws(() => pcTargets({ ...pc, gameId: randomUUID() }), /untrusted/)
  assert.throws(() => pcTargets({ ...pc, parts: [{ ...pc.parts[0], bytes: 1 }] }), /range/)
  assert.throws(
    () =>
      pcTargets({ ...pc, parts: [{ ...pc.parts[0], uploadUrl: pc.parts[0].uploadUrl + '&partNumber=2' }] }),
    /untrusted/,
  )
  const mp4 = Buffer.from('0000ftypisom')
  const receipt = media(mp4)
  assert.throws(() => mediaTarget({ ...receipt, assetId: randomUUID() }), /untrusted/)
  assert.throws(
    () => mediaTarget({ ...receipt, headers: { ...receipt.headers, Authorization: 'denied' } }),
    /headers/,
  )
  const item = await prepare('file.mp4', mp4, 'media')
  const done = await uploadArtifact(item.path, receipt, {
    send: async (_url, stream, headers) => {
      assert.equal(headers['Content-Type'], 'video/mp4')
      const out = []
      for await (const b of stream) out.push(b)
      assert.deepEqual(Buffer.concat(out), mp4)
      return 201
    },
  })
  assert.equal(done.next, 'complete_media_upload')
  await assert.rejects(prepare('file.exe', mp4, 'pc'), /mismatch/)
  await assert.rejects(prepare('a.txt', mp4, 'media'), /unsupported/)
  const path = resolve(root, 'file.mp4')
  await truncate(path, 200 * 1024 ** 2 + 1)
  await assert.rejects(prepareArtifact({ ...opts, path, purpose: 'media' }), /size/)
})
test('authenticated bridge redacts both kinds of private URLs, binds to account and preserves originals', async (t) => {
  const { root, opts } = await fixture(t)
  const data = Buffer.from('MZexample')
  const path = resolve(root, 'app.exe')
  await writeFile(path, data)
  let accountId = 'user'
  const remote = {
    close: async () => {},
    callTool: async ({ name }) => ({
      structuredContent:
        name === 'get_account' ? { accountId } : name === 'get_pc_upload_parts' ? batch(data) : media(data),
    }),
  }
  const [c, s] = InMemoryTransport.createLinkedPair()
  const bridge = await serve({ ...opts, remote, transport: s })
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(c)
  const call = async (name, args) => {
    const res = await client.callTool({ name, arguments: args })
    assert.doesNotMatch(JSON.stringify(res), /uploadUrl|Signature|cloudflarestorage|private/)
    return JSON.parse(res.content[0].text)
  }
  try {
    const file = await call('prepare_local_artifact', { path, purpose: 'pc' })
    assert.equal(file.path, undefined)
    const part = await call('get_pc_upload_parts', { gameId, buildId, firstPart: 1, count: 1 })
    assert.ok(part.uploadId)
    const asset = await call('start_media_upload', {
      gameId,
      mime: 'video/mp4',
      bytes: data.length,
      sha256: hash(data),
    })
    assert.equal(asset.assetId, assetId)
    await assert.rejects(
      call('upload_local_artifact', { artifactHandle: file.artifactHandle, uploadId: asset.uploadId }),
      /identity/,
    )
    accountId = 'switched'
    await assert.rejects(
      call('upload_local_artifact', { artifactHandle: file.artifactHandle, uploadId: part.uploadId }),
      /account_changed/,
    )
  } finally {
    await client.close()
    await bridge.close()
  }
  assert.deepEqual(await readFile(path), data)
})
