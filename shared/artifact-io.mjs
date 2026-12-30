import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { resolve, relative, isAbsolute, dirname, parse } from 'node:path'
import { homedir } from 'node:os'
import { request } from 'node:https'

export const inside = (root, path) => {
  const rel = relative(root, path)
  return (
    rel === '' ||
    (!rel.startsWith('..' + (process.platform === 'win32' ? '\\' : '/')) && rel !== '..' && !isAbsolute(rel))
  )
}
export const same = (a, b) =>
  a.dev === b.dev &&
  a.ino === b.ino &&
  a.size === b.size &&
  a.mtimeMs === b.mtimeMs &&
  a.ctimeMs === b.ctimeMs

/** Check every ancestor, including Windows junctions, before accessing a file. */
export async function unlinkedPath(path) {
  const absolute = resolve(path)
  let part = absolute
  while (part !== parse(part).root) {
    if ((await lstat(part)).isSymbolicLink()) throw Error('linked_path_forbidden')
    part = dirname(part)
  }
  const canonical = await realpath(absolute)
  // Windows expands ordinary 8.3 names (e.g. RUNNER~1) as well as casing.
  // Accept aliases only when both names identify the very same non-link inode,
  // and check the canonical ancestors too. Never relax junction rejection.
  if (relative(canonical, absolute) !== '') {
    if (process.platform !== 'win32' || !same(await lstat(canonical), await lstat(absolute)))
      throw Error('linked_path_forbidden')
    let canonicalPart = canonical
    while (canonicalPart !== parse(canonicalPart).root) {
      if ((await lstat(canonicalPart)).isSymbolicLink()) throw Error('linked_path_forbidden')
      canonicalPart = dirname(canonicalPart)
    }
  }
  return canonical
}
export async function permittedPath(path, roots) {
  if (!Array.isArray(roots) || !roots.length) throw Error('allowed_game_directory_required')
  const absolute = await unlinkedPath(path)
  let permitted = false
  for (const root of roots) {
    const reviewed = await unlinkedPath(root)
    if (
      reviewed === parse(reviewed).root ||
      relative(homedir(), reviewed) === '' ||
      !(await lstat(reviewed)).isDirectory()
    )
      throw Error('specific_game_directory_required')
    if (inside(reviewed, absolute)) permitted = true
  }
  if (!permitted) throw Error('path_outside_allowed_game_directory')
  return absolute
}
export async function readStable(path, limit, expected, allowEmpty = false) {
  const absolute = await unlinkedPath(path),
    before = expected ?? (await lstat(absolute))
  if (!before.isFile() || before.size > limit || before.size < (allowEmpty ? 0 : 1))
    throw Error('invalid_artifact_size_or_type')
  const handle = await open(absolute, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    if (!same(before, await handle.stat())) throw Error('artifact_changed')
    const data = await handle.readFile()
    if (
      data.length !== before.size ||
      !same(before, await handle.stat()) ||
      !same(before, await lstat(absolute)) ||
      (await unlinkedPath(absolute)) !== absolute
    )
      throw Error('artifact_changed')
    return data
  } finally {
    await handle.close()
  }
}

export async function openStable(path, limit, expected, allowEmpty = false) {
  const absolute = await unlinkedPath(path),
    before = expected ?? (await lstat(absolute))
  if (!before.isFile() || before.size > limit || before.size < (allowEmpty ? 0 : 1))
    throw Error('invalid_artifact_size_or_type')
  const handle = await open(absolute, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  const check = async () => {
    if (
      !same(before, await handle.stat()) ||
      !same(before, await lstat(absolute)) ||
      (await unlinkedPath(absolute)) !== absolute
    )
      throw Error('artifact_changed')
  }
  try {
    await check()
    return { handle, check }
  } catch (error) {
    await handle.close()
    throw error
  }
}
export async function* stableChunks(path, limit, expected, allowEmpty = false) {
  const input = await openStable(path, limit, expected, allowEmpty)
  try {
    for await (const chunk of input.handle.createReadStream({ autoClose: false, highWaterMark: 64 * 1024 }))
      yield chunk
    await input.check()
  } finally {
    await input.handle.close()
  }
}

export function signedTarget(raw) {
  if (typeof raw !== 'string') throw Error('invalid_upload_receipt')
  const url = new URL(raw),
    account = /^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(url.hostname),
    bucket = /^[a-z0-9][a-z0-9-]*\.[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(url.hostname)
  const path = bucket ? url.pathname : account ? url.pathname.replace(/^\/[a-z0-9][a-z0-9-]*(?=\/)/, '') : ''
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.hash ||
    (url.port && url.port !== '443') ||
    !path
  )
    throw Error('untrusted_upload_target')
  if (
    url.searchParams.getAll('X-Amz-Signature').length !== 1 ||
    !/^[a-f0-9]{64}$/.test(url.searchParams.get('X-Amz-Signature') ?? '')
  )
    throw Error('unsigned_upload_target')
  return { url, path }
}

export function sendPut(url, data, headers, signal, requester = request) {
  return new Promise((resolve, reject) => {
    const req = requester(url, { method: 'PUT', headers, signal }, (res) => {
      res.resume()
      resolve(res.statusCode)
    })
    // uploadArtifact owns the pinned file handle and must verify it once more
    // after the response. Destroying this stream here would close it too early.
    req.setTimeout(120000, () => req.destroy())
    req.on('close', () => {
      data.unpipe(req)
      data.pause()
    })
    req.on('error', () => reject(Error('upload_unconfirmed_query_status')))
    data.on('error', () => req.destroy())
    data.pipe(req)
  })
}
