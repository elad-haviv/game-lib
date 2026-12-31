import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { createReadStream, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { db, dayOf, getSetting, setSetting } from './db.ts'
import { speech } from './tts.ts'
import { addReading, endReading, markReading, readingAudio, readingState } from './reading.ts'
import { allPages, dropPage, livePages, pageOf, pageSpeech, renew, savePage, scanPage, showPage, voices } from './pages.ts'
import { parseRead } from '../shared/page.ts'
import { SENTENCES } from '../shared/reading.ts'
import { ANIMALS, LADDER, STAGES, plays, skillLevel, type Level, type Skill, type Stage } from '../shared/levels.ts'
import { KEEP, parseSum, type SumAnswer } from '../shared/sums.ts'
import { clipText, type Gender } from '../shared/phrases.ts'

const DIST = process.env.DIST_DIR ?? './dist'
const PARENT_MS = 15 * 60_000
const YEAR = 400 * 24 * 3600

class Fail extends Error {
  status: number
  constructor(status: number, code: string) { super(code); this.status = status }
}
interface Child { id: number; name: string; nikud: string; animal: string; stage: Stage; gender: Gender; limit_min: number; sort: number }
interface Device { id: number; label: string; created: string; seen: string; parent_until: number }

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const same = (a: string, b: string) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)))
const hashPin = (pin: string, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(pin, salt, 32).toString('hex')}`
const pinOk = (pin: string, stored: string) => same(hashPin(pin, stored.split(':')[0]), stored)

// נעילה אחרי 5 ניסיונות שגויים, לרבע שעה. נשמר במסד כדי שהפעלה מחדש לא תאפס.
function guard(name: string, check: () => boolean) {
  const [n, until] = JSON.parse(getSetting(`lock-${name}`) ?? '[0,0]') as [number, number]
  const now = Date.now()
  if (n >= 5 && now < until) throw new Fail(429, 'locked')
  if (check()) return setSetting(`lock-${name}`, '[0,0]')
  setSetting(`lock-${name}`, JSON.stringify([now < until ? n + 1 : 1, now + PARENT_MS]))
  throw new Fail(403, 'wrong')
}

async function bytes(req: IncomingMessage, max: number): Promise<Buffer> {
  const parts: Buffer[] = []
  let size = 0
  for await (const c of req) {
    size += (c as Buffer).length
    if (size > max) throw new Fail(413, 'too_big')
    parts.push(c as Buffer)
  }
  return Buffer.concat(parts)
}
async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Fail(415, 'json_only')
  const raw = await bytes(req, 300_000)
  let v: unknown
  try { v = JSON.parse(raw.toString()) } catch { throw new Fail(400, 'bad_json') }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Fail(400, 'bad_json')
  return v as Record<string, unknown>
}

const str = (v: unknown, max: number) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw new Fail(400, 'bad_value')
  return v.trim()
}
const oneOf = <T extends string>(v: unknown, list: readonly T[]) => {
  if (!list.includes(v as T)) throw new Fail(400, 'bad_value')
  return v as T
}
const limitOf = (v: unknown) => {
  if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 240) throw new Fail(400, 'bad_value')
  return v as number
}
const pinOf = (v: unknown) => {
  if (typeof v !== 'string' || !/^\d{6}$/.test(v)) throw new Fail(400, 'bad_value')
  return v
}

function deviceOf(req: IncomingMessage): Device | undefined {
  const t = /(?:^|;\s*)gl=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
  if (!t) return
  const d = db.prepare('SELECT * FROM devices WHERE token_hash = ?').get(sha(t)) as Device | undefined
  if (d && d.seen !== dayOf(Date.now())) db.prepare('UPDATE devices SET seen = ? WHERE id = ?').run(dayOf(Date.now()), d.id)
  return d
}

const children = () => db.prepare('SELECT * FROM children ORDER BY sort, id').all() as unknown as Child[]
const childOf = (id: unknown) => {
  const c = db.prepare('SELECT * FROM children WHERE id = ?').get(Number(id)) as Child | undefined
  if (!c) throw new Fail(404, 'no_child')
  return c
}

export function progress(c: Child) {
  const today = dayOf(Date.now())
  const rows = db.prepare("SELECT type, key, ok, day FROM events WHERE child_id = ? AND type IN ('answer','letter','ttt') ORDER BY at, rowid").all(c.id) as
    { type: string; key: string; ok: number; day: string }[]
  const by = new Map<string, { ok: boolean; day: string }[]>()
  for (const r of rows) {
    const k = `${r.type}:${r.key}`
    if (!by.has(k)) by.set(k, [])
    by.get(k)!.push({ ok: !!r.ok, day: r.day })
  }
  const skills: Partial<Record<Skill, Level>> = {}
  if (plays(c.stage)) for (const s of LADDER[c.stage as 'kinder']) skills[s] = skillLevel(by.get(`answer:${s}`) ?? [])
  // תרגילי חיבור וחיסור: 40 האחרונים בכל שלב, מהישן לחדש
  const seen = new Map<number, number>()
  const sums = (db.prepare("SELECT key, n, day FROM events WHERE child_id = ? AND type = 'answer' AND game = 'sums' ORDER BY at DESC, rowid DESC").all(c.id) as { key: string; n: number; day: string }[])
    .map((r) => parseSum(r.key, r.n, r.day)).filter((x) => {
      if (!x) return false
      seen.set(x.step, (seen.get(x.step) ?? 0) + 1)
      return seen.get(x.step)! <= KEEP
    }).reverse() as SumAnswer[]
  const reading = (db.prepare("SELECT key, ok, day FROM events WHERE child_id = ? AND game = 'reading' AND key <> '' ORDER BY at DESC, rowid DESC LIMIT 400").all(c.id) as { key: string; ok: number; day: string }[])
    .map((r) => parseRead(r.key, !!r.ok, r.day)).filter((x) => x !== null).reverse()
  const letters: Record<string, Level> = {}
  for (const [k, v] of by) if (k.startsWith('letter:')) letters[k.slice(7)] = v.filter((x) => x.ok).length >= 2 ? 2 : 1
  const sum = (sql: string, ...a: (string | number)[]) => Number((db.prepare(sql).get(...a) as { v: number | null }).v ?? 0)
  return {
    skills, letters, sums, reading,
    tttWins: (by.get('ttt:won') ?? []).length,
    stickers: sum("SELECT COUNT(*) v FROM events WHERE child_id = ? AND type = 'round'", c.id),
    todaySec: sum("SELECT SUM(n) v FROM events WHERE child_id = ? AND type = 'time' AND day = ?", c.id, today),
  }
}

const publicChild = (c: Child) => ({
  id: c.id, name: c.name, nikud: c.nikud || c.name, animal: c.animal, stage: c.stage, gender: c.gender, limitMin: c.limit_min, ...progress(c),
})

/** שבעת הימים האחרונים: דקות לכל יום, מספר סיבובים לכל משחק */
function week(c: Child) {
  const days = Array.from({ length: 7 }, (_, i) => dayOf(Date.now() - (6 - i) * 86_400_000))
  const time = new Map((db.prepare("SELECT day, SUM(n) s FROM events WHERE child_id = ? AND type = 'time' AND day >= ? GROUP BY day").all(c.id, days[0]) as { day: string; s: number }[]).map((r) => [r.day, r.s]))
  const games = db.prepare("SELECT game, COUNT(*) rounds, MAX(at) last FROM events WHERE child_id = ? AND type = 'round' GROUP BY game ORDER BY last DESC").all(c.id)
  return { days: days.map((day) => ({ day, min: Math.round((time.get(day) ?? 0) / 60) })), games }
}

const TYPES = ['answer', 'letter', 'ttt', 'round', 'time'] as const
const GAMES = ['math', 'sums', 'letters', 'english', 'ttt', 'reading', 'app'] as const
function saveEvents(list: unknown) {
  if (!Array.isArray(list) || list.length > 500) throw new Fail(400, 'bad_value')
  const now = Date.now()
  const known = new Set(children().map((c) => c.id))
  const ins = db.prepare('INSERT OR IGNORE INTO events(id, child_id, type, game, key, ok, n, at, day) VALUES(?,?,?,?,?,?,?,?,?)')
  db.exec('BEGIN')
  try {
    for (const e of list as Record<string, unknown>[]) {
      // אירוע פגום או של ילד שנמחק נזרק, כדי שלא יתקע את התור בטלפון לנצח
      if (!e || typeof e.id !== 'string' || !/^[\w-]{8,64}$/.test(e.id) || !known.has(e.child as number)) continue
      if (!TYPES.includes(e.type as 'time') || !GAMES.includes(e.game as 'app')) continue
      const key = typeof e.key === 'string' ? e.key.slice(0, 40) : ''
      const n = Number.isFinite(e.n) ? Math.max(0, Math.min(e.type === 'time' ? 120 : 1000, Math.round(e.n as number))) : 0
      const at = Number.isFinite(e.at) && (e.at as number) > now - 30 * 86_400_000 && (e.at as number) < now + 60_000 ? Math.round(e.at as number) : now
      ins.run(e.id, e.child as number, e.type as string, e.game as string, key, e.ok ? 1 : 0, n, at, dayOf(at))
    }
    db.exec('COMMIT')
  } catch (err) { db.exec('ROLLBACK'); throw err }
}

const childFields = (b: Record<string, unknown>) => [
  str(b.name, 30), typeof b.nikud === 'string' ? b.nikud.trim().slice(0, 60) : '', oneOf(b.animal, ANIMALS), oneOf(b.stage, STAGES), oneOf(b.gender, ['f', 'm']),
] as const

async function api(req: IncomingMessage, res: ServerResponse, path: string, q: URLSearchParams): Promise<unknown> {
  const m = req.method ?? 'GET'
  if (path === '/health') { db.prepare('SELECT 1').get(); return { ok: true } }
  if (m !== 'GET') {
    // בקשה שמשנה נתונים חייבת לבוא מהאתר עצמו
    const o = req.headers.origin
    if (o && new URL(o).host !== (req.headers['x-forwarded-host'] ?? req.headers.host)) throw new Fail(403, 'origin')
  }
  if (path === '/pair' && m === 'POST') {
    const b = await body(req), want = process.env.FAMILY_PASSWORD
    if (!want || want.length < 8) throw new Fail(503, 'no_family_password')
    guard('pair', () => typeof b.password === 'string' && same(b.password, want))
    const token = randomBytes(32).toString('base64url'), today = dayOf(Date.now())
    db.prepare('INSERT INTO devices(token_hash, label, created, seen) VALUES(?,?,?,?)').run(sha(token), str(b.label, 40), today, today)
    const secure = process.env.INSECURE_COOKIE ? '' : ' Secure;'
    res.setHeader('set-cookie', `gl=${token}; Path=/; Max-Age=${YEAR}; HttpOnly;${secure} SameSite=Lax`)
    return { ok: true }
  }

  const dev = deviceOf(req)
  if (!dev) throw new Fail(401, 'not_paired')
  const pin = getSetting('pin')

  if (path === '/state' && m === 'GET') return { children: children().map(publicChild), pinSet: !!pin, today: dayOf(Date.now()) }
  if (path === '/events' && m === 'POST') { saveEvents((await body(req)).events); return { ok: true } }
  if (path.startsWith('/say/') && m === 'GET') {
    const id = path.slice(5), animal = oneOf(q.get('who') ?? 'lady', ANIMALS)
    const c = q.has('child') ? childOf(q.get('child')) : undefined
    const text = id === 'name' && c ? `הַיי ${c.nikud || c.name}!` : clipText(id, c?.gender)
    if (!text) throw new Fail(404, 'no_clip')
    const wav = await speech(animal, text)
    if (!wav) throw new Fail(503, 'no_speech')
    res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'cache-control': 'private, max-age=86400' })
    res.end(wav)
    return
  }
  if (path === '/read' && m === 'GET') return { pages: livePages() }
  const rc = /^\/read\/(\d+)\/(\d+)$/.exec(path)
  if (rc && m === 'GET') {
    const p = pageOf(Number(rc[1])), wav = p && await pageSpeech(p, Number(rc[2]), oneOf(q.get('who') ?? 'lady', ANIMALS))
    if (!wav) throw new Fail(p ? 503 : 404, 'no_speech')
    res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'cache-control': 'private, max-age=604800' }).end(wav)
    return
  }
  const open = () => db.prepare('UPDATE devices SET parent_until = ? WHERE id = ?').run(Date.now() + PARENT_MS, dev.id)
  if (path === '/parent/pin' && m === 'POST') {
    const b = await body(req), next = pinOf(b.pin)
    // קוד ראשון נקבע פעם אחת; אחר כך צריך להיות בתוך אזור ההורים כדי להחליף
    if (pin && dev.parent_until < Date.now()) throw new Fail(403, 'closed')
    setSetting('pin', hashPin(next))
    open()
    return { ok: true }
  }
  if (path === '/parent/login' && m === 'POST') {
    const b = await body(req)
    if (!pin) throw new Fail(409, 'no_pin')
    guard(`pin-${dev.id}`, () => typeof b.pin === 'string' && pinOk(b.pin, pin))
    open()
    return { ok: true }
  }
  if (!path.startsWith('/parent/')) throw new Fail(404, 'not_found')
  if (dev.parent_until < Date.now()) throw new Fail(403, 'closed')

  const id = /^\/parent\/(?:child|device)\/(\d+)$/.exec(path)?.[1]
  if (path === '/parent/close' && m === 'POST') { db.prepare('UPDATE devices SET parent_until = 0 WHERE id = ?').run(dev.id); return { ok: true } }
  if (path === '/parent/overview' && m === 'GET') {
    return {
      children: children().map((c) => ({ ...publicChild(c), nikudRaw: c.nikud, ...week(c) })),
      devices: (db.prepare('SELECT id, label, created, seen FROM devices ORDER BY id').all() as unknown as Device[]).map((d) => ({ ...d, me: d.id === dev.id })),
    }
  }
  if (path === '/parent/limit' && m === 'POST') { db.prepare('UPDATE children SET limit_min = ?').run(limitOf((await body(req)).limitMin)); return { ok: true } }
  if (path === '/parent/child' && m === 'POST') {
    if (children().length >= 12) throw new Fail(409, 'too_many')
    const r = db.prepare('INSERT INTO children(name, nikud, animal, stage, gender, sort) VALUES(?,?,?,?,?,(SELECT COALESCE(MAX(sort),0)+1 FROM children))').run(...childFields(await body(req)))
    return { id: Number(r.lastInsertRowid) }
  }
  if (id && path.startsWith('/parent/child/')) {
    const c = childOf(id)
    if (m === 'PUT') {
      const b = await body(req)
      if ('limitMin' in b) db.prepare('UPDATE children SET limit_min = ? WHERE id = ?').run(limitOf(b.limitMin), c.id)
      if ('name' in b) db.prepare('UPDATE children SET name = ?, nikud = ?, animal = ?, stage = ?, gender = ? WHERE id = ?').run(...childFields(b), c.id)
      return { ok: true }
    }
    if (m === 'DELETE') {
      // scope=events מוחק רק את ההתקדמות, scope=child מוחק גם את הפרופיל
      const scope = oneOf(q.get('scope'), ['events', 'child'])
      if (scope === 'child') db.prepare('DELETE FROM children WHERE id = ?').run(c.id)
      else db.prepare('DELETE FROM events WHERE child_id = ?').run(c.id)
      return { ok: true }
    }
  }
  if (id && path.startsWith('/parent/device/') && m === 'DELETE') { db.prepare('DELETE FROM devices WHERE id = ?').run(Number(id)); return { ok: true } }

  // דפי הקריאה. ההוספה ארוכה, ולכן כל צעד מאריך את הכניסה.
  if (path.startsWith('/parent/pages')) {
    open()
    const list = () => ({ pages: allPages().map((p) => ({ ...p, voices: voices(p) })) })
    if (path === '/parent/pages' && m === 'GET') return list()
    if (path === '/parent/pages/scan' && m === 'POST') {
      if (req.headers['content-type'] !== 'image/jpeg') throw new Fail(415, 'jpeg_only')
      const img = await bytes(req, 4_000_000)
      if (img.length < 500 || img[0] !== 0xff || img[1] !== 0xd8) throw new Fail(400, 'bad_value')
      const p = await scanPage(img)
      if (p === 'limit') throw new Fail(429, 'scan_limit')
      if (!p) throw new Fail(502, 'scan_failed')
      return { page: p }
    }
    if (path === '/parent/pages' && m === 'POST') {
      const p = savePage(await body(req))
      if (!p) throw new Fail(400, 'bad_page')
      return { ...list(), id: p.id }
    }
    const pm = /^\/parent\/pages\/(\d+)(?:\/(show|voice))?$/.exec(path), p = pm && pageOf(Number(pm[1]))
    if (!p) throw new Fail(404, 'no_page')
    if (pm[2] === 'show' && m === 'POST') { showPage(p.id, !!(await body(req)).live); return list() }
    if (pm[2] === 'voice' && m === 'POST') { if (!renew(p, Number((await body(req)).n))) throw new Fail(400, 'bad_value'); return list() }
    if (!pm[2] && m === 'PUT') { if (!savePage(await body(req), p.id)) throw new Fail(400, 'bad_page'); return list() }
    if (!pm[2] && m === 'DELETE') { dropPage(p.id); return list() }
    throw new Fail(404, 'not_found')
  }

  // בדיקת ההקשבה, זמני
  if (path === '/parent/reading' && m === 'GET') return readingState()
  if (path === '/parent/reading' && m === 'DELETE') { endReading(); return readingState() }
  const rd = /^\/parent\/reading\/(\d)$/.exec(path)?.[1], n = Number(rd)
  if (rd && n < SENTENCES.length) {
    if (m === 'GET') {
      const wav = readingAudio(n)
      if (!wav) throw new Fail(404, 'no_recording')
      res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'cache-control': 'no-store' }).end(wav)
      return
    }
    open() // הבדיקה ארוכה, ולכן כל צעד מאריך את הכניסה ברבע שעה
    if (m === 'POST') {
      let wav: Buffer | undefined
      if (req.headers['content-type'] === 'audio/wav') {
        wav = await bytes(req, 1_500_000)
        if (wav.length < 1000 || wav.subarray(0, 4).toString() !== 'RIFF') throw new Fail(400, 'bad_value')
      } else await body(req) // בקשת JSON ריקה: לנסות שוב לזהות הקלטה שמורה
      const r = await addReading(n, wav)
      if (r !== 'ok') throw new Fail(409, r)
      return readingState()
    }
    if (m === 'PUT') {
      if (!markReading(n, (await body(req)).wrong)) throw new Fail(400, 'bad_value')
      return readingState()
    }
  }
  throw new Fail(404, 'not_found')
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
}
function file(req: IncomingMessage, res: ServerResponse, path: string) {
  let p: string
  try { p = join(DIST, normalize('/' + decodeURIComponent(path))) } catch { res.writeHead(400).end(); return }
  let st = statSync(p, { throwIfNoEntry: false })
  if (!st?.isFile()) {
    if (extname(p)) { res.writeHead(404).end(); return }
    p = join(DIST, 'index.html')
    st = statSync(p, { throwIfNoEntry: false })
    if (!st) { res.writeHead(404).end(); return }
  }
  const tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`
  const head = {
    'content-type': MIME[extname(p)] ?? 'application/octet-stream', etag: tag,
    'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  }
  if (req.headers['if-none-match'] === tag) { res.writeHead(304, head).end(); return }
  res.writeHead(200, { ...head, 'content-length': st.size })
  if (req.method === 'HEAD') res.end()
  else createReadStream(p).pipe(res)
}

export const app = createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('x-frame-options', 'DENY')
  res.setHeader('referrer-policy', 'no-referrer')
  res.setHeader('x-robots-tag', 'noindex')
  try {
    const u = new URL(req.url ?? '/', 'http://x')
    if (!u.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end()
      return file(req, res, u.pathname)
    }
    const out = await api(req, res, u.pathname.slice(4), u.searchParams)
    if (out !== undefined) res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(out))
  } catch (e) {
    const f = e instanceof Fail ? e : new Fail(500, 'server')
    if (f.status === 500) console.error(e)
    if (!res.headersSent) res.writeHead(f.status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify({ error: f.message }))
  }
})
