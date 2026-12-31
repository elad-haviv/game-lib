import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DATA, getSetting, setSetting } from './db.ts'
import { SENTENCES, totalsOf, wordsOf, type Reading, type ReadingState, type Totals } from '../shared/reading.ts'

// בדיקה חד-פעמית: עד 10 הקלטות, כל אחת נשלחת לזיהוי בלי שום פרט מזהה.
// הכול בקבצים מחוץ למסד, כדי ששום הקלטה או תמליל לא ייכנסו לגיבוי היומי.
const DIR = join(DATA, 'reading'), STATE = join(DIR, 'state.json'), DONE = 'reading-done'
const KEEP_MS = 7 * 86_400_000
const MODEL = 'openai/whisper-large-v3-turbo'
type Saved = { started: number; items: (Reading | null)[] }

const load = (): Saved => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) as Saved : { started: Date.now(), items: SENTENCES.map(() => null) })
const store = (s: Saved) => { writeFileSync(STATE + '.tmp', JSON.stringify(s)); renameSync(STATE + '.tmp', STATE) }
const wavFile = (i: number) => join(DIR, `${i}.wav`)
const busy = new Set<number>()

export function readingState(): ReadingState {
  const done = getSetting(DONE)
  if (done) return { items: SENTENCES.map(() => null), closed: true, totals: JSON.parse(done) as Totals }
  const { items } = load()
  return { items, closed: false, totals: totalsOf(items) }
}
export const readingAudio = (i: number) => (existsSync(wavFile(i)) ? readFileSync(wavFile(i)) : null)

/** wav חסר = ניסיון נוסף להקלטה ששמורה כבר. משפט שזוהה לא נשלח שוב. */
export async function addReading(i: number, wav?: Buffer): Promise<'ok' | 'closed' | 'taken' | 'missing'> {
  if (getSetting(DONE)) return 'closed'
  if (busy.has(i) || typeof load().items[i]?.heard === 'string' || (wav && existsSync(wavFile(i)))) return 'taken'
  if (!wav && !existsSync(wavFile(i))) return 'missing'
  busy.add(i)
  try {
    mkdirSync(DIR, { recursive: true })
    if (wav) {
      writeFileSync(wavFile(i), wav)
      const s = load()
      s.items[i] = { heard: null, wrong: null }
      store(s)
    }
    const heard = await transcribe(wav ?? readFileSync(wavFile(i)))
    if (getSetting(DONE)) return 'closed' // נמחק בזמן ההמתנה
    const s = load()
    s.items[i] = { heard, wrong: s.items[i]?.wrong ?? null }
    store(s)
    return 'ok'
  } finally { busy.delete(i) }
}

export function markReading(i: number, wrong: unknown): boolean {
  const n = wordsOf(SENTENCES[i]).length
  if (!Array.isArray(wrong) || !wrong.every((x) => Number.isInteger(x) && x >= 0 && x < n)) return false
  const s = load()
  if (getSetting(DONE) || !s.items[i]) return false
  s.items[i] = { ...s.items[i]!, wrong: [...new Set(wrong as number[])].sort() }
  store(s)
  return true
}

/** מוחק את ההקלטות והתמלילים וסוגר את הבדיקה. נשארים רק המספרים המסכמים. */
export function endReading() {
  if (!getSetting(DONE)) setSetting(DONE, JSON.stringify(totalsOf(load().items)))
  rmSync(DIR, { recursive: true, force: true })
}
/** ביטחון: בדיקה שנשכחה נמחקת לבד אחרי שבוע */
export function purgeReading(now = Date.now()) {
  if (existsSync(DIR) && (getSetting(DONE) || now - (existsSync(STATE) ? load().started : statSync(DIR).mtimeMs) > KEEP_MS)) endReading()
}

async function transcribe(wav: Buffer): Promise<string | null> {
  const key = process.env.OPENROUTER_API_KEY
  if (!key) return null
  try {
    const r = await fetch(process.env.STT_URL ?? 'https://openrouter.ai/api/v1/audio/transcriptions', {
      method: 'POST', signal: AbortSignal.timeout(30_000),
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      // חברה אחת בלבד, ורק במסלול שמתחייב לא לשמור מידע. אם הוא לא זמין הבקשה נכשלת ולא עוברת לחברה אחרת.
      body: JSON.stringify({
        model: MODEL, language: 'he', input_audio: { data: wav.toString('base64'), format: 'wav' },
        provider: { only: ['deepinfra'], allow_fallbacks: false, zdr: true, data_collection: 'deny' },
      }),
    })
    if (!r.ok) { console.error('stt', r.status); return null }
    const { text } = await r.json() as { text?: unknown }
    return typeof text === 'string' ? text.trim().slice(0, 500) : null
  } catch (e) {
    console.error('stt', (e as Error).name)
    return null
  }
}
