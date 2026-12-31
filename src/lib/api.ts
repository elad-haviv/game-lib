import type { Animal, Level, Levels, Stage } from '../../shared/levels'
import type { SumAnswer } from '../../shared/sums'
import type { ReadAnswer } from '../../shared/page'
import type { Gender } from '../../shared/phrases'

export interface Child {
  id: number; name: string; nikud: string; animal: Animal; stage: Stage; gender: Gender; limitMin: number
  skills: Levels; letters: Record<string, Level>; tttWins: number; sums: SumAnswer[]; reading: ReadAnswer[]; stickers: number; todaySec: number
}
export interface FamilyState { children: Child[]; pinSet: boolean; today: string }
export interface ChildReport extends Child {
  nikudRaw: string
  days: { day: string; min: number }[]
  games: { game: string; rounds: number; last: number }[]
}
export interface Overview { children: ChildReport[]; devices: { id: number; label: string; seen: string; me: boolean }[] }

export class ApiError extends Error {
  status: number
  constructor(status: number, code: string) { super(code); this.status = status }
}

export async function api<T = { ok: true }>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch('/api' + path, {
    method, signal: AbortSignal.timeout(15_000),
    ...(method === 'GET' || method === 'DELETE' ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new ApiError(r.status, j.error ?? '')
  return j
}

// ───────── תור אירועים ─────────
// נשמר בטלפון ונשלח כשיש רשת. לכל אירוע מזהה משלו, ולכן שליחה כפולה לא נספרת פעמיים.
export interface GameEvent { child: number; type: 'answer' | 'letter' | 'ttt' | 'round' | 'time'; game: 'math' | 'sums' | 'letters' | 'english' | 'ttt' | 'reading' | 'app'; key?: string; ok?: boolean; n?: number }
type Queued = GameEvent & { id: string; at: number }
const KEY = 'game-lib-queue'
const read = (): Queued[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { return [] } }
let queue = read()
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(queue)) } catch { /* אחסון חסום: התור נשאר בזיכרון */ } }
let sending: Promise<void> | null = null
let timer: ReturnType<typeof setTimeout> | undefined

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')

export function track(e: GameEvent) {
  queue.push({ ...e, id: newId(), at: Date.now() })
  save()
  clearTimeout(timer)
  timer = setTimeout(() => void flush(), 1500)
}
export function flush(): Promise<void> {
  if (sending) return sending
  const run = (async () => {
    try {
      while (queue.length) {
        const part = queue.slice(0, 200)
        await api('/events', 'POST', { events: part })
        queue = queue.slice(part.length)
        save()
      }
    } catch { /* יישלח בפעם הבאה */ }
  })()
  sending = run
  void run.then(() => { sending = null })
  return run
}
addEventListener('online', () => void flush())
document.addEventListener('visibilitychange', () => void flush())
setInterval(() => { if (queue.length) void flush() }, 30_000)
