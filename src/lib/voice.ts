// הקול של הדמות. סדר העדיפויות: הקלטה מוכנה, דיבור חי מהשרת, הקול של הטלפון. הטקסט תמיד מוצג בבועה.
import { audioCtx, speak as deviceSpeak, stopSpeaking } from './audio'
import { PHRASES, clipText, isGendered, numberClips, type Gender } from '../../shared/phrases'
import type { Animal } from '../../shared/levels'

export interface Speaker { id: number; animal: Animal; gender: Gender }
/** מזהה משפט, או מספר שמורכב מהקלטות */
export type Line = (string | number)[]

const RECORDED: Animal[] = ['lady', 'cow'] // תיקיות ב-public/voice
const TAIL: Record<string, string> = { before: '?', after: '?', more: '?', less: '?', build: '.' }

export function lineText(line: Line, g: Gender) {
  const first = String(line[0])
  return line.filter((x) => x !== 'name').map((x) => (typeof x === 'number' ? String(x) : clipText(x, g) ?? '')).join(' ') + (line.length > 1 ? TAIL[first] ?? '' : '')
}

const cache = new Map<string, Promise<AudioBuffer | null>>()
function load(url: string, ms: number): Promise<AudioBuffer | null> {
  let p = cache.get(url)
  if (!p) {
    p = (async () => {
      const ctx = audioCtx()
      if (!ctx) return null
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
        return r.ok ? await ctx.decodeAudioData(await r.arrayBuffer()) : null
      } catch { return null }
    })()
    cache.set(url, p)
    void p.then((b) => { if (!b) cache.delete(url) })
  }
  // הדיבור החי יכול להתעכב. לא מחכים לו מעבר לזמן הקצוב, אבל הוא נשמר לפעם הבאה.
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))])
}

const recorded = (id: string, s: Speaker) =>
  RECORDED.includes(s.animal) && id !== 'name' && !(s.gender === 'm' && isGendered(id)) && !(s.animal === 'cow' && id === 'hi') && !(s.animal === 'lady' && id === 'hi_cow')
/** קולות של דפי הקריאה: לא קבצים קבועים אלא טקסט שמוקלט בשרת */
const own = new Map<string, { url: string; text: string }>()
export function addClips(list: { id: string; url: string; text: string }[]) { for (const c of list) own.set(c.id, c) }
const clip = (id: string, s: Speaker) =>
  own.has(id) ? load(`${own.get(id)!.url}&who=${s.animal}`, 6000) : recorded(id, s) ? load(`/voice/${s.animal}/${id}.mp3`, 5000) : load(`/api/say/${id}?who=${s.animal}&child=${s.id}`, id === 'name' ? 3000 : 1800)

let turn = 0
let node: AudioBufferSourceNode | null = null
let meter: AnalyserNode | null = null
let talking = false
let muted = false
try { muted = localStorage.getItem('game-lib-mute') === '1' } catch { /* */ }

export const isMuted = () => muted
export function setMuted(m: boolean) {
  muted = m
  try { localStorage.setItem('game-lib-mute', m ? '1' : '0') } catch { /* */ }
  if (m) hush()
}
export function hush() {
  turn++
  talking = false
  try { node?.stop() } catch { /* */ }
  node = null
  stopSpeaking()
}

const buf = new Uint8Array(256)
/** עוצמת הדיבור 0 עד 1 לתנועת הפה, או 1- כשהדמות שותקת */
export function level(): number {
  if (!talking) return -1
  if (!node || !meter) return Math.abs(Math.sin(performance.now() / 90)) * 0.7
  meter.getByteTimeDomainData(buf)
  let s = 0
  for (const v of buf) s += (v - 128) ** 2
  return Math.min(1, Math.sqrt(s / buf.length) / 26)
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** אומרת את השורה. מסתיים כשהדיבור נגמר או כששורה אחרת החליפה אותה. */
export async function say(line: Line, s: Speaker): Promise<void> {
  hush()
  if (muted) return
  const me = turn
  const ids = line.flatMap((x) => (typeof x === 'number' ? numberClips(x) : [x]))
  const clips = ids.map((id) => clip(id, s))
  for (let i = 0; i < ids.length; i++) {
    const b = await clips[i]
    if (me !== turn) return
    if (b) await playBuffer(b, me)
    else if (ids[i] !== 'name') {
      const text = own.get(ids[i])?.text ?? clipText(ids[i], s.gender) ?? ''
      talking = true
      deviceSpeak(text)
      await wait(500 + text.replace(/[\u05b0-\u05c7]/g, '').length * 85)
    }
    if (me !== turn) return
  }
  talking = false
}

function playBuffer(b: AudioBuffer, me: number) {
  return new Promise<void>((done) => {
    const ctx = audioCtx()!
    if (ctx.state !== 'running') void ctx.resume()
    const n = ctx.createBufferSource()
    if (!meter) { meter = ctx.createAnalyser(); meter.fftSize = 256; meter.connect(ctx.destination) }
    n.buffer = b
    n.connect(meter)
    n.onended = () => { if (node === n) node = null; done() }
    // דפדפן שלא נתן לשמע להיפתח לא יקרא ל-onended, ואז ממשיכים לבד
    setTimeout(() => { if (me === turn && node === n && ctx.state !== 'running') { node = null; done() } }, b.duration * 1000 + 400)
    node = n
    talking = true
    n.start()
  })
}

/** טוען מראש את מה שעומדים לומר */
export function preload(ids: string[], s: Speaker) {
  for (const id of ids) if (own.has(id) || recorded(id, s)) void clip(id, s)
}
export const PRAISE = ['right1', 'right2', 'right3']
export const phraseIds = Object.keys(PHRASES)
