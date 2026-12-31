import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DATA, dayOf, getSetting, setSetting } from './db.ts'

// דיבור חי: המודל הזול והמהיר. ההקלטות המוכנות (public/voice) נעשו ב-gemini-3.8-flash-tts, באותם קולות.
const MODEL = process.env.TTS_MODEL ?? 'google/gemini-3.8-flash-lite-tts'
// דפי הקריאה מוקלטים פעם אחת מראש, ולכן במודל המדויק יותר ועם מכסה משלהם
const PAGE_MODEL = process.env.PAGE_TTS_MODEL ?? 'google/gemini-3.8-flash-tts'
const PAGE_DAILY = Number(process.env.PAGE_TTS_DAILY_MAX ?? 400)
const PAGE_STYLE = 'Native Israeli Hebrew speaker, warm and friendly, reading to a six year old. Say only the given text, clearly and a little slowly, exactly as vowelized.'
export type Use = 'live' | 'page'
const VOICES: Record<string, string> = { lady: 'Leda', cow: 'Aoede', ele: 'Puck', duck: 'Kore' }
const DAILY = Number(process.env.TTS_DAILY_MAX ?? 150)
const pending = new Map<string, Promise<Buffer | null>>()

const voiceOf = (animal: string) => VOICES[animal] ?? VOICES.lady
export const speechFile = (animal: string, text: string, use: Use) =>
  join(DATA, 'tts', createHash('sha256').update(`${use === 'page' ? PAGE_MODEL : MODEL}|${voiceOf(animal)}|${text}`).digest('hex') + '.wav')
/** מוחק הקלטה שיצאה לא טוב, כדי שתוקלט מחדש */
export const forget = (animal: string, text: string) => rmSync(speechFile(animal, text, 'page'), { force: true })

/** מחזיר WAV, מהדיסק אם כבר הוקלט. null = אין מפתח, נגמרה המכסה היומית או שהמודל נכשל. */
export function speech(animal: string, text: string, use: Use = 'live'): Promise<Buffer | null> {
  const voice = voiceOf(animal), file = speechFile(animal, text, use)
  if (existsSync(file)) return Promise.resolve(readFileSync(file))
  let p = pending.get(file)
  if (!p) {
    p = make(voice, text, file, use).finally(() => pending.delete(file))
    pending.set(file, p)
  }
  return p
}

/** עוטף שמע גולמי (24kHz, ערוץ אחד, 16 סיביות) בכותרת WAV */
function wav(pcm: Buffer): Buffer {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28)
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([h, pcm])
}

async function make(voice: string, input: string, file: string, use: Use): Promise<Buffer | null> {
  const key = process.env.OPENROUTER_API_KEY
  if (!key) return null
  const page = use === 'page', k = `tts-${page ? 'page-' : ''}${dayOf(Date.now())}`, used = Number(getSetting(k) ?? 0)
  if (used >= (page ? PAGE_DAILY : DAILY)) return null
  setSetting(k, String(used + 1))
  try {
    const r = await fetch(process.env.TTS_URL ?? 'https://openrouter.ai/api/v1/audio/speech', {
      method: 'POST', signal: AbortSignal.timeout(page ? 45_000 : 20_000),
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: page ? PAGE_MODEL : MODEL, voice, input, response_format: 'wav', ...(page ? { instructions: PAGE_STYLE } : {}) }),
    })
    if (!r.ok) { console.error('tts', r.status); return null }
    let b: Buffer = Buffer.from(await r.arrayBuffer())
    if (r.headers.get('content-type')?.startsWith('audio/pcm')) b = wav(b)
    if (b.subarray(0, 4).toString() !== 'RIFF') { console.error('tts: not a wav file'); return null }
    writeFileSync(file + '.tmp', b)
    renameSync(file + '.tmp', file)
    return b
  } catch (e) {
    console.error('tts', (e as Error).name)
    return null
  }
}
