import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { cleanPage, clipsOf, nextUp, parseRead, readKey, sound, stationTasks, stationsOf, type ReadingPage } from '../shared/page.ts'

// תוכן מומצא. דפים אמיתיים לא נכנסים לקוד.
const PAGE = {
  title: 'הַכֶּלֶב', sounds: ['אוּ', 'בּוּ', 'גוּ', 'דוּ'],
  words: ['סוּס', 'חוּט', 'בּוּל', 'גוּר', 'תּוּת'].map((t) => ({ t, ...(t === 'תּוּת' ? { pic: 'strawberry' } : {}) })),
  story: ['הַגּוּר רָץ.', 'הַגּוּר אָכַל תּוּת.'],
  questions: [{ after: 1, q: 'מָה אָכַל הַגּוּר?', opts: [{ t: 'תּוּת', pic: 'strawberry' }, { t: 'דָּג', pic: 'fish' }, { t: 'חוּט' }] }],
  scene: [{ pic: 'tree', bottom: 5, h: 50, x: [10, 10, null] }],
}
const page = { ...cleanPage(PAGE)!, id: 7, v: 1, live: true, created: '2026-01-01' } as ReadingPage

test('a page is cleaned, and an empty one is refused', () => {
  assert.equal(cleanPage(null), null)
  assert.equal(cleanPage({ title: 'x', sounds: ['a'] }), null)
  const p = cleanPage({ ...PAGE, words: [{ t: 'סוּס', pic: 'dragon' }, { t: 'סוּס' }, {}], questions: [{ after: 99, q: 'מי?', opts: [{ t: 'א' }, { t: 'ב' }] }], scene: [{ pic: 'tree', bottom: 5, h: 5, x: [1] }] })!
  assert.deepEqual(p.words, [{ t: 'סוּס' }])
  assert.equal(p.questions[0].after, 1)
  assert.equal(p.scene, undefined)
  assert.deepEqual(stationsOf(page), ['sounds', 'words', 'story'])
  assert.ok(clipsOf(page).includes('הַגּוּר'), 'a single story word can be heard')
})

test('every task has one right answer among different options', () => {
  for (let n = 0; n < 200; n++) for (const s of stationsOf(page)) for (const t of stationTasks(page, s, [])) {
    if (t.k === 'story') continue
    const opts: string[] = t.k === 'q' ? t.opts.map((o) => o.t) : t.opts, right = t.k === 'hear' ? t.t : t.right
    assert.equal(new Set(opts).size, opts.length)
    assert.ok(opts.length > 1 && opts.includes(right))
  }
  assert.deepEqual(stationTasks(page, 'story', []).map((t) => t.k), ['story', 'story', 'q'])
})

test('words that sound the same are never offered together', () => {
  assert.equal(sound('כָּתַב'), sound('כַּטָב'))
  assert.equal(sound('קַר'), sound('כָּר'))
  assert.notEqual(sound('שָׁר'), sound('שִׁיר'))
  const p = { ...page, words: ['סָפַר', 'סַפָר', 'סִיר', 'סוּס', 'סַל'].map((t) => ({ t })) }
  for (let n = 0; n < 50; n++) for (const t of stationTasks(p, 'words', [])) if (t.k === 'hear') assert.equal(t.opts.filter((o) => sound(o) === sound(t.t)).length, 1)
})

test('a word that was missed comes back first', () => {
  const a = (what: string, ok: boolean) => parseRead(readKey(7, 'w', what), ok, '')!
  assert.deepEqual(nextUp(['א', 'ב', 'ג'], [a('א', true), a('ג', false)], 3), ['ג', 'ב', 'א'])
  assert.equal(parseRead('n5', true, ''), null)
})

const heard: { model: string; input: string }[] = [], chats: { provider: object; messages: { content: { image_url?: { url: string } }[] }[] }[] = []
let reply = JSON.stringify(PAGE)
const fake = createServer(async (req, res) => {
  let s = ''
  for await (const c of req) s += c
  if (req.url === '/tts') { heard.push(JSON.parse(s)); return void res.end('RIFF-fake') }
  chats.push(JSON.parse(s))
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content: reply } }] }))
})
let base = '', cookie = '', app: typeof import('../server/app.ts').app, pages: typeof import('../server/pages.ts')
const call = async (path: string, method = 'GET', body?: unknown) => {
  const jpeg = Buffer.isBuffer(body)
  const r = await fetch(base + path, { method, headers: { cookie, ...(body ? { 'content-type': jpeg ? 'image/jpeg' : 'application/json' } : {}) }, body: body ? jpeg ? new Uint8Array(body) : JSON.stringify(body) : undefined })
  if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie')!.split(';')[0]
  return { status: r.status, json: r.headers.get('content-type')?.includes('json') ? await r.json() : null }
}
before(async () => {
  await new Promise<void>((r) => fake.listen(0, r))
  const at = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`
  Object.assign(process.env, { DATA_DIR: mkdtempSync(join(tmpdir(), 'gp-')), FAMILY_PASSWORD: 'test-family-pass', INSECURE_COOKIE: '1', OPENROUTER_API_KEY: 'k', TTS_URL: `${at}/tts`, CHAT_URL: `${at}/chat` })
  app = (await import('../server/app.ts')).app
  pages = await import('../server/pages.ts')
  await new Promise<void>((r) => app.listen(0, r))
  base = `http://127.0.0.1:${(app.address() as AddressInfo).port}/api`
})
after(() => { app.close(); fake.close(); app.closeAllConnections(); fake.closeAllConnections() })

test('only parents add pages, and a page shows after approval', async () => {
  assert.equal((await call('/read')).status, 401)
  await call('/pair', 'POST', { password: 'test-family-pass', label: 'x' })
  assert.equal((await call('/parent/pages')).status, 403)
  assert.equal((await call('/parent/pages/scan', 'POST', Buffer.alloc(900))).status, 403)
  await call('/parent/pin', 'POST', { pin: '123456' })

  assert.equal((await call('/parent/pages/scan', 'POST', Buffer.alloc(900))).status, 400, 'not a photo')
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(900)])
  const scan = await call('/parent/pages/scan', 'POST', jpeg)
  assert.equal(scan.json.page.title, PAGE.title)
  assert.deepEqual(chats[0].provider, { zdr: true, data_collection: 'deny', require_parameters: true })
  assert.ok(chats[0].messages[0].content[1].image_url!.url.startsWith('data:image/jpeg;base64,/9g'))
  assert.equal((await call('/parent/pages')).json.pages.length, 0, 'a scan alone saves nothing')
  reply = 'not json'
  assert.equal((await call('/parent/pages/scan', 'POST', jpeg)).status, 502)

  const { id } = (await call('/parent/pages', 'POST', scan.json.page)).json
  assert.equal((await call('/read')).json.pages.length, 0)
  await pages.prepare(id)
  assert.deepEqual((await call('/parent/pages')).json.pages[0].voices, { ready: clipsOf(page).length, total: clipsOf(page).length })
  assert.equal((await call(`/parent/pages/${id}/show`, 'POST', { live: true })).json.pages[0].live, true)
  const [live] = (await call('/read')).json.pages
  assert.equal(live.title, PAGE.title)

  const n = heard.length
  assert.equal((await call(`/read/${id}/0?who=lady`)).status, 200)
  assert.equal(heard.length, n, 'the voice was ready')
  assert.equal((await call(`/read/${id}/999?who=lady`)).status, 503)
  await call(`/parent/pages/${id}/voice`, 'POST', { n: 0 })
  assert.equal((await call(`/read/${id}/0?who=lady`)).status, 200)
  assert.deepEqual([heard.length, heard.at(-1)!.input], [n + 1, PAGE.sounds[0]])

  const put = await call(`/parent/pages/${id}`, 'PUT', { ...PAGE, scene: undefined, title: 'חָדָשׁ' })
  assert.equal(put.json.pages[0].title, 'חָדָשׁ')
  assert.equal(put.json.pages[0].scene.length, 1, 'the drawn story survives an edit')
  assert.equal(put.json.pages[0].live, true)
  await pages.prepare(id)
  assert.equal((await call(`/parent/pages/${id}`, 'DELETE')).json.pages.length, 0)
})

test('answers come back as reading history', async () => {
  const { id } = (await call('/parent/child', 'POST', { name: 'T', nikud: '', animal: 'lady', stage: 'grade1', gender: 'f' })).json
  const key = readKey(7, 'w', 'תּוּת')
  await call('/events', 'POST', { events: [
    { id: 'reading-test-1', child: id, type: 'answer', game: 'reading', key, ok: false, n: 1, at: Date.now() - 5 },
    { id: 'reading-test-2', child: id, type: 'round', game: 'reading', key: readKey(7, 'end', 'words'), at: Date.now() }] })
  const [c] = (await call('/state')).json.children
  assert.deepEqual(c.reading.map((a: { kind: string; what: string; ok: boolean }) => [a.kind, a.what, a.ok]), [['w', 'תּוּת', false], ['end', 'words', false]])
  assert.equal(c.stickers, 1)
})

test('the first page is added once and stays deleted', async () => {
  const raw = Buffer.from(JSON.stringify({ key: 'a', page: PAGE })).toString('base64')
  pages.seedPage(raw)
  assert.equal(pages.livePages().length, 1)
  pages.dropPage(pages.livePages()[0].id)
  pages.seedPage(raw)
  assert.equal(pages.allPages().length, 0)
  pages.seedPage('garbage')
})
