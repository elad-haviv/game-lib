import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DATA, dayOf, getSetting, setSetting } from './db.ts'

// דיבור חי: המודל הזול והמהיר. ההקלטות המוכנות (public/voice) נעשו ב-gemini-3.8-flash-tts, באותם קולות.
const MODEL = process.env.TTS_MODEL ?? 'google/gemini-3.8-flash-lite-tts'
const VOICES: Record<string, string> = { lady: 'Leda', cow: 'Aoede', ele: 'Puck', duck: 'Kore' }
const DAILY = Number(process.env.TTS_DAILY_MAX ?? 150)
const pending = new Map<string, Promise<Buffer | null>>()

/** מחזיר WAV, מהדיסק אם כבר הוקלט. null = אין מפתח, נגמרה המכסה היומית או שהמודל נכשל. */
export function speech(animal: string, text: string): Promise<Buffer | null> {
  const voice = VOICES[animal] ?? VOICES.lady
  const file = join(DATA, 'tts', createHash('sha256').update(`${MODEL}|${voice}|${text}`).digest('hex') + '.wav')
  if (existsSync(file)) return Promise.resolve(readFileSync(file))
  let p = pending.get(file)
  if (!p) {
    p = make(voice, text, file).finally(() => pending.delete(file))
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

async function make(voice: string, input: string, file: string): Promise<Buffer | null> {
  const key = process.env.OPENROUTER_API_KEY
  if (!key) return null
  const k = `tts-${dayOf(Date.now())}`, used = Number(getSetting(k) ?? 0)
  if (used >= DAILY) return null
  setSetting(k, String(used + 1))
  try {
    const r = await fetch(process.env.TTS_URL ?? 'https://openrouter.ai/api/v1/audio/speech', {
      method: 'POST', signal: AbortSignal.timeout(20_000),
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, voice, input, response_format: 'wav' }),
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
