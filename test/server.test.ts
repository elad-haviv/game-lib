import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import type { AddressInfo } from 'node:net'

const dir = mkdtempSync(join(tmpdir(), 'gl-'))
Object.assign(process.env, { DATA_DIR: dir, FAMILY_PASSWORD: 'test-family-pass', INSECURE_COOKIE: '1', OPENROUTER_API_KEY: 'k' })
const spoken: string[] = []
const tts = createServer(async (req, res) => {
  let s = ''
  for await (const c of req) s += c
  spoken.push(JSON.parse(s).input)
  res.end(Buffer.from('RIFF-fake-wav'))
})
const sent: { model: string; provider: object; input_audio: { data: string } }[] = []
let sttFails = false
const stt = createServer(async (req, res) => {
  let s = ''
  for await (const c of req) s += c
  sent.push(JSON.parse(s))
  res.writeHead(sttFails ? 500 : 200, { 'content-type': 'application/json' }).end(JSON.stringify({ text: 'ה-כ-לב רץ בים' }))
})
let base = '', cookie = ''
let app: typeof import('../server/app.ts').app
let dbm: typeof import('../server/db.ts')
const call = async (path: string, method = 'GET', body?: unknown, extra: Record<string, string> = {}) => {
  const r = await fetch(base + path, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, set: r.headers.get('set-cookie'), json: r.headers.get('content-type')?.includes('json') ? await r.json() : await r.arrayBuffer() }
}
before(async () => {
  await new Promise<void>((r) => tts.listen(0, r))
  process.env.TTS_URL = `http://127.0.0.1:${(tts.address() as AddressInfo).port}`
  await new Promise<void>((r) => stt.listen(0, r))
  process.env.STT_URL = `http://127.0.0.1:${(stt.address() as AddressInfo).port}`
  app = (await import('../server/app.ts')).app
  dbm = await import('../server/db.ts')
  await new Promise<void>((r) => app.listen(0, r))
  base = `http://127.0.0.1:${(app.address() as AddressInfo).port}/api`
})
after(() => { app.close(); tts.close(); stt.close(); app.closeAllConnections(); tts.closeAllConnections(); stt.closeAllConnections() })

test('nothing is readable before pairing', async () => {
  for (const p of ['/state', '/parent/overview', '/say/right1']) assert.equal((await call(p)).status, 401)
  assert.equal((await call('/events', 'POST', { events: [] })).status, 401)
  assert.equal((await call('/pair', 'POST', { password: 'nope', label: 'x' })).status, 403)
  assert.equal((await call('/pair', 'POST', { password: 'test-family-pass', label: 'x' }, { origin: 'https://evil.example' })).status, 403)
  const r = await call('/pair', 'POST', { password: 'test-family-pass', label: 'phone' })
  assert.equal(r.status, 200)
  assert.match(r.set!, /HttpOnly/)
  cookie = r.set!.split(';')[0]
  assert.deepEqual((await call('/state')).json.children, [])
})

test('the parents area needs the code and locks after five wrong tries', async () => {
  assert.equal((await call('/parent/overview')).status, 403)
  assert.equal((await call('/parent/pin', 'POST', { pin: '12ab56' })).status, 400)
  assert.equal((await call('/parent/pin', 'POST', { pin: '123456' })).status, 200)
  assert.equal((await call('/parent/overview')).status, 200)
  await call('/parent/close', 'POST', {})
  assert.equal((await call('/parent/pin', 'POST', { pin: '999999' })).status, 403, 'a child cannot replace the code')
  for (let i = 0; i < 5; i++) assert.equal((await call('/parent/login', 'POST', { pin: '000000' })).status, 403)
  assert.equal((await call('/parent/login', 'POST', { pin: '123456' })).status, 429)
  dbm.db.exec("DELETE FROM settings WHERE key LIKE 'lock-%'")
  assert.equal((await call('/parent/login', 'POST', { pin: '123456' })).status, 200)
  assert.ok(!dbm.getSetting('pin')!.includes('123456'))
})

test('children, events, time limit and deletion', async () => {
  const kid = { name: 'Test', nikud: '', animal: 'cow', stage: 'kinder', gender: 'f' }
  assert.equal((await call('/parent/child', 'POST', { ...kid, animal: 'dragon' })).status, 400)
  const { id } = (await call('/parent/child', 'POST', kid)).json
  const other = (await call('/parent/child', 'POST', { ...kid, name: 'Other' })).json.id
  await call(`/parent/child/${id}`, 'PUT', { limitMin: 15 })
  const at = Date.now(), ev = (n: number, x: object) => ({ id: `event-${n}-abcdef`, child: id, game: 'math', at, ...x })
  const events = [ev(1, { type: 'time', n: 60 }), ev(2, { type: 'round' }), ev(3, { type: 'letter', key: 'א', ok: true }), ev(4, { type: 'letter', key: 'א', ok: true }),
    ev(7, { type: 'letter', game: 'english', key: 'A', ok: true }), ev(8, { type: 'answer', game: 'sums', key: 's1:3+2:20', ok: false, n: 2 }), ev(5, { type: 'hack' }), { ...ev(6, { type: 'round' }), child: 999 }]
  await call('/events', 'POST', { events })
  await call('/events', 'POST', { events }) // שליחה חוזרת לא נספרת פעמיים
  const c = (await call('/state')).json.children[0]
  assert.deepEqual(c.sums.map((x: { day: string }) => ({ ...x, day: '' })), [{ step: 1, fact: '3+2', pic: 2, help: false, miss: 2, day: '' }])
  assert.deepEqual([c.limitMin, c.todaySec, c.stickers, c.letters['א'], c.letters.A], [15, 60, 1, 2, 1])
  const o = (await call('/parent/overview')).json
  assert.equal(o.children[0].days.at(-1).min, 1)
  assert.equal(o.children[1].stickers, 0)
  await call('/parent/limit', 'POST', { limitMin: 20 })
  assert.deepEqual((await call('/state')).json.children.map((x: { limitMin: number }) => x.limitMin), [20, 20])
  assert.equal((await call(`/parent/child/${id}`, 'DELETE')).status, 400)
  await call(`/parent/child/${id}?scope=events`, 'DELETE')
  assert.equal((await call('/state')).json.children[0].stickers, 0)
  await call(`/parent/child/${other}?scope=child`, 'DELETE')
  assert.equal((await call('/state')).json.children.length, 1)
})

test('speech takes phrase ids only and records each one once', async () => {
  assert.equal((await call('/say/anything-else')).status, 404)
  assert.equal((await call('/say/constructor')).status, 404)
  await call('/say/right1?who=lady')
  await call('/say/right1?who=lady')
  assert.equal(spoken.length, 1)
  const id = (await call('/state')).json.children[0].id
  assert.equal((await call(`/say/name?who=cow&child=${id}`)).status, 200)
  assert.match(spoken[1], /Test/)
})

test('the reading check: one recording per sentence, marks, totals, and nothing left after deletion', async () => {
  const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(2000)])
  const post = (n: number, b: Buffer | string, type = 'audio/wav') => fetch(`${base}/parent/reading/${n}`, { method: 'POST', headers: { cookie, 'content-type': type }, body: new Uint8Array(Buffer.from(b)) })
  await call('/parent/close', 'POST', {})
  assert.equal((await post(0, wav)).status, 403)
  await call('/parent/login', 'POST', { pin: '123456' })
  assert.equal((await post(0, 'nope')).status, 400)
  assert.equal((await post(0, '{}', 'application/json')).status, 409, 'nothing to retry')
  assert.equal(sent.length, 0)
  assert.equal((await post(0, wav)).status, 200)
  assert.equal((await post(0, wav)).status, 409, 'a sentence is sent once')
  assert.equal(sent.length, 1)
  assert.deepEqual(Object.keys(sent[0]).sort(), ['input_audio', 'language', 'model', 'provider'])
  assert.deepEqual(sent[0].provider, { only: ['deepinfra'], allow_fallbacks: false, zdr: true, data_collection: 'deny' })
  sttFails = true
  assert.equal((await (await post(1, wav)).json()).items[1].heard, null)
  sttFails = false
  assert.equal(typeof (await (await post(1, '{}', 'application/json')).json()).items[1].heard, 'string')
  assert.equal((await call('/parent/reading/0')).status, 200)
  assert.equal((await call('/parent/reading/0', 'PUT', { wrong: [9] })).status, 400)
  const { totals } = (await call('/parent/reading/0', 'PUT', { wrong: [2] })).json
  assert.deepEqual(totals, { right: 2, rightHeard: 2, wrong: 1, wrongCaught: 1, sentences: 1 })
  const { purgeReading } = await import('../server/reading.ts')
  purgeReading()
  assert.ok(existsSync(join(dir, 'reading', '0.wav')))
  purgeReading(Date.now() + 8 * 86_400_000)
  assert.ok(!existsSync(join(dir, 'reading')))
  const end = (await call('/parent/reading')).json
  assert.deepEqual([end.closed, end.totals], [true, totals])
  assert.equal((await post(2, wav)).status, 409, 'the check is over')
})

test('heard words: syllables, glued words, restarts, skips and mistakes', async () => {
  const { SENTENCES, heardWords } = await import('../shared/reading.ts')
  const h = (t: string) => heardWords(SENTENCES[0], t).map(Number).join('')
  assert.equal(h('הכלב רץ בגן.'), '111')
  assert.equal(h('ה-כ-לב-רץ-בגן'), '111')
  assert.equal(h('הכ, הכ, הכלברץ בגן'), '111')
  assert.equal(h('הכלב בגן'), '101')
  assert.equal(h('הכלב רץ בגינה'), '110')
  assert.equal(h(''), '000')
  for (const s of SENTENCES) assert.ok(heardWords(s, s).every(Boolean), s)
})

test('backup is written once a day and a device can be removed', async () => {
  dbm.backup(); dbm.backup()
  assert.equal(readdirSync(join(dir, 'backup')).length, 1)
  const me = (await call('/parent/overview')).json.devices[0]
  await call(`/parent/device/${me.id}`, 'DELETE')
  assert.equal((await call('/state')).status, 401)
})

test("the father's letter strokes are unchanged", async () => {
  const { LETTERS } = await import('../src/games/letters/data.ts')
  assert.equal(LETTERS.length, 22)
  assert.equal(createHash('sha256').update(JSON.stringify(LETTERS)).digest('hex'), 'be5e45909fc643549de6f1a035cf2030239182849f26aec7f53c0f1eeada07cc')
})
