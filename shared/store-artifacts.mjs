import { createHash } from 'node:crypto'
import { basename, extname, resolve } from 'node:path'
import { open, unlink } from 'node:fs/promises'
import { openStable, sendPut, stableChunks, signedTarget } from './artifact-io.mjs'

const partSize = 16 * 1024 ** 2
const maxBuild = 20 * 1024 ** 3
const id = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const types = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
}
const limit = (mime) => (mime.startsWith('video/') ? 200 * 1024 ** 2 : 10 * 1024 ** 2)
const signature = (b, ext) => {
  switch (ext) {
    case '.exe':
      return b.toString('ascii', 0, 2) === 'MZ'
    case '.msi':
      return b.toString('hex', 0, 8) === 'd0cf11e0a1b11ae1'
    case '.zip':
      return b.toString('hex', 0, 4) === '504b0304'
    case '.mp4':
      return b.toString('ascii', 4, 8) === 'ftyp'
    case '.webm':
      return b.toString('hex', 0, 4) === '1a45dfa3'
    case '.png':
      return b.toString('hex', 0, 8) === '89504e470d0a1a0a'
    case '.jpeg':
    case '.jpg':
      return b.toString('hex', 0, 3) === 'ffd8ff'
    case '.webp':
      return b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'
    default:
      return false
  }
}

// Freeze the existing export without executing it, extracting it or packing a Web ZIP.
// Keep large Windows installers off the JS heap. Only the private copy is disposable.
export async function freezeStoreFile(source, outputDirectory, artifactHandle, purpose) {
  const filename = basename(source),
    ext = extname(filename).toLowerCase()
  const pc = purpose === 'pc'
  if (pc ? !/^[A-Za-z0-9][A-Za-z0-9._-]{0,115}\.(exe|msi|zip)$/i.test(filename) : !Object.hasOwn(types, ext))
    throw Error('unsupported_store_file')
  const contentType = pc ? 'application/octet-stream' : types[ext]
  const path = resolve(outputDirectory, artifactHandle + ext)
  const out = await open(path, 'wx', 0o600)
  const hash = createHash('sha256')
  let bytes = 0
  try {
    for await (const chunk of stableChunks(source, pc ? maxBuild : limit(contentType))) {
      if (!bytes && !signature(chunk, ext)) throw Error('store_file_type_mismatch')
      await out.writeFile(chunk)
      hash.update(chunk)
      bytes += chunk.length
    }
    await out.close()
    return { artifactHandle, path, purpose, filename, contentType, bytes, sha256: hash.digest('hex') }
  } catch (e) {
    await out.close()
    await unlink(path).catch(() => {})
    throw e
  }
}

function identity(receipt, max) {
  if (
    receipt.method !== 'PUT' ||
    !id.test(receipt.gameId) ||
    !Number.isSafeInteger(receipt.bytes) ||
    receipt.bytes < 1 ||
    receipt.bytes > max ||
    !/^[a-f0-9]{64}$/.test(receipt.sha256)
  )
    throw Error('invalid_artifact_identity')
}
export function mediaTarget(receipt) {
  const mime = receipt.headers?.['Content-Type']
  if (
    !Object.values(types).includes(mime) ||
    receipt.headers['If-None-Match'] !== '*' ||
    Object.keys(receipt.headers).length !== 2
  )
    throw Error('unexpected_upload_headers')
  identity(receipt, limit(mime))
  const { url, path } = signedTarget(receipt.uploadUrl)
  if (
    !id.test(receipt.assetId) ||
    !['sandbox', 'live'].some((env) => path === '/store-media/v1/' + env + '/' + receipt.assetId + '/source')
  )
    throw Error('untrusted_upload_target')
  return url
}
export function pcTargets(receipt) {
  identity(receipt, maxBuild)
  if (
    !id.test(receipt.buildId) ||
    receipt.chunkSize !== partSize ||
    !Array.isArray(receipt.parts) ||
    !receipt.parts.length ||
    receipt.parts.length > 16
  )
    throw Error('invalid_upload_receipt')
  let previous, target, upload
  const parts = receipt.parts.map(({ number, bytes, uploadUrl }) => {
    const start = (number - 1) * partSize
    if (
      !Number.isSafeInteger(number) ||
      number < 1 ||
      start >= receipt.bytes ||
      bytes !== Math.min(partSize, receipt.bytes - start) ||
      (previous && number !== previous + 1)
    )
      throw Error('invalid_part_range')
    const { url, path } = signedTarget(uploadUrl)
    const [, prefix, env, game, key, ...rest] = path.split('/')
    const token = url.searchParams.getAll('uploadId')
    if (
      prefix !== 'pc' ||
      !['live', 'sandbox'].includes(env) ||
      game !== receipt.gameId ||
      !id.test(key) ||
      rest.length ||
      token.length !== 1 ||
      !token[0] ||
      url.searchParams.getAll('partNumber').join() !== String(number) ||
      (previous && (target !== url.origin + url.pathname || upload !== token[0]))
    )
      throw Error('untrusted_upload_target')
    target = url.origin + url.pathname
    upload = token[0]
    previous = number
    return { number, bytes, start, url }
  })
  if (receipt.nextPart !== (previous * partSize < receipt.bytes ? previous + 1 : null))
    throw Error('invalid_part_range')
  return parts
}

// The bridge may reuse a verified fingerprint for subsequent ranges of the
// same private snapshot. Any stat change forces a full hash before another PUT.
export async function uploadPcParts(path, receipt, { signal, send = sendPut, cache } = {}) {
  const parts = pcTargets(receipt)
  const input = await openStable(path, receipt.bytes)
  try {
    const stat = await input.handle.stat({ bigint: true })
    const fingerprint = [
      path,
      stat.dev,
      stat.ino,
      stat.size,
      stat.ctimeNs,
      stat.mtimeNs,
      receipt.sha256,
    ].join(':')
    if (Number(stat.size) !== receipt.bytes) throw Error('artifact_identity_mismatch')
    if (cache?.fingerprint !== fingerprint) {
      const hash = createHash('sha256')
      for await (const chunk of input.handle.createReadStream({ autoClose: false })) {
        signal?.throwIfAborted()
        hash.update(chunk)
      }
      await input.check()
      if (hash.digest('hex') !== receipt.sha256) throw Error('artifact_identity_mismatch')
      if (cache) cache.fingerprint = fingerprint
    }
    for (const { url, start, bytes } of parts) {
      signal?.throwIfAborted()
      await input.check()
      const stream = input.handle.createReadStream({ autoClose: false, start, end: start + bytes - 1 })
      const status = await send(url, stream, { 'Content-Length': String(bytes) }, signal)
      if (![200, 201, 204].includes(status)) throw Error('retry_same_pc_parts')
      await input.check()
    }
    return {
      buildId: receipt.buildId,
      uploaded: parts.map((p) => p.number),
      nextPart: receipt.nextPart,
      next: receipt.nextPart ? 'get_pc_upload_parts' : 'complete_pc_build',
    }
  } finally {
    await input.handle.close()
  }
}
