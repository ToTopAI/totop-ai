import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, writeFile, readFile, realpath, symlink, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { zipSync } from 'fflate'
import {
  preparePublishingCopy,
  publishingPrompt,
  buildPublishingCopy,
  readPublishingBuild,
} from '../shared/publishing.mjs'
import { createGameProject, buildHtmlGame } from '../shared/game-dev.mjs'
import { prepareArtifact } from '../shared/artifacts.mjs'
const hash = (b) => createHash('sha256').update(b).digest('hex')
const html = '<button id="start">Play</button><script src="game.js"></script>'
const original = 'await sdk.init();start()'
async function fixture(t, js = original) {
  const tmp = await mkdtemp(resolve(await realpath(tmpdir()), 'publishing-'))
  t.after(() => rm(tmp, { recursive: true, force: true }))
  const directory = resolve(tmp, 'project'),
    outputDirectory = resolve(tmp, 'private'),
    src = resolve(directory, 'src')
  await mkdir(src, { recursive: true })
  await mkdir(outputDirectory)
  await writeFile(resolve(src, '.env'), 'PRIVATE_TEST_SENTINEL')
  await writeFile(resolve(src, 'index.html'), html)
  await writeFile(resolve(src, 'game.js'), js)
  const data = {
    'index.html': Buffer.from(html),
    'game.js': Buffer.from(js),
    'totop-game.global.js': Buffer.from('external sdk'),
    'images/pic.png': Buffer.from([0, 2, 3]),
  }
  const baseZip = Buffer.from(zipSync(data))
  return { directory, outputDirectory, src, baseZip, sha256: hash(baseZip), gameId: randomUUID(), data }
}
const patch = JSON.stringify({
  summary: 'removed required host',
  edits: [{ file: 'game.js', find: 'await sdk.init();', replace: '' }],
})
test('only exact original runtime sources may enter an adaptation, never local extras', async (t) => {
  const f = await fixture(t)
  const copy = await preparePublishingCopy(f)
  const messages = await publishingPrompt(copy, {
    channel: 'taptap',
    instructions: 'Allow a standalone start',
  })
  assert.doesNotMatch(
    JSON.stringify(messages),
    /PRIVATE_TEST_SENTINEL|external sdk|images\/pic|publishing-\w/,
  )
  assert.equal(messages.length, 2)
  const result = await buildPublishingCopy(copy, patch)
  assert.equal(result.gameplayStatus, 'not_run')
  assert.equal(result.changes.length, 1)
  const { files, bytes } = await readPublishingBuild(copy, result)
  assert.equal(hash(bytes), result.artifact.sha256)
  assert.deepEqual(Object.keys(files).sort(), Object.keys(f.data).sort())
  assert.equal(Buffer.from(files['game.js']).toString(), 'start()')
  assert.equal(await readFile(resolve(f.src, 'game.js'), 'utf8'), original)
  assert.equal(await readFile(resolve(copy.base, 'game.js'), 'utf8'), original)
  await writeFile(result.artifact.path, 'tampered')
  await assert.rejects(readPublishingBuild(copy, result), /local_expired/)
})
test('reject changed release, project links, secrets, unsafe model edits and duplicate matches', async (t) => {
  const f = await fixture(t)
  await assert.rejects(preparePublishingCopy({ ...f, sha256: 'b'.repeat(64) }), /mismatch/)
  const copy = await preparePublishingCopy(f)
  for (const edits of [
    [{ file: '../game.js', find: 'a', replace: 'b' }],
    [{ file: 'totop-game.global.js', find: 'external', replace: 'a' }],
    [{ file: 'game.js', find: 't', replace: 'λ' }],
    [{ file: 'game.js', find: 'await', replace: 'api_key="longsecret"' }],
    [{ file: 'game.js', find: 'not here', replace: 'okay' }],
  ]) {
    await assert.rejects(
      buildPublishingCopy(copy, JSON.stringify({ edits, summary: 'invalid' })),
      /model_result/,
    )
  }
  await writeFile(resolve(f.src, 'game.js'), 'different build')
  await assert.rejects(preparePublishingCopy(f), /mismatch/)
  await rm(resolve(f.src, 'game.js'))
  await symlink(resolve(f.src, 'index.html'), resolve(f.src, 'game.js'))
  await assert.rejects(preparePublishingCopy(f))
  await assert.rejects(
    preparePublishingCopy(await fixture(t, 'const apiKey = "not_a_public_secret"')),
    /sensitive/,
  )
})
test('ToTop starter export maps back to src and leaves both original builds untouched', async (t) => {
  const f = await fixture(t),
    root = resolve(f.directory, 'other')
  await createGameProject({ destination: root, roots: [f.directory] })
  const output = await buildHtmlGame({ path: root, roots: [f.directory] })
  const a = await prepareArtifact({
    path: output.directory,
    purpose: 'game',
    roots: [root],
    outputDirectory: resolve(f.outputDirectory, 'exports'),
  })
  const copy = await preparePublishingCopy({
    ...f,
    directory: root,
    baseZip: await readFile(a.path),
    sha256: a.sha256,
  })
  assert.ok(copy.editable.includes('game.js'))
  assert.ok(!copy.editable.some((n) => n.includes('totop-game')))
  assert.equal(hash(await readFile(a.path)), a.sha256)
})
