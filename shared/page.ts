// דף קריאה שבועי: התוכן נשמר רק במסד שבשרת. כאן רק המבנה, הבדיקות ובחירת התרגילים.
export const PICS = {
  apple: 'תפוח', strawberry: 'תות', pear: 'אגס', grapes: 'ענבים', balloon: 'בלון', butterfly: 'פרפר', flower: 'פרח', fish: 'דג', duck: 'ברווז',
  croc: 'תנין', star: 'כוכב', home: 'בית עם גג', elephant: 'פיל', snake: 'נחש', boy: 'ילד', tree: 'אילן', goat: 'גדי', chalk: 'גיר', man: 'איש', notes: 'שיר',
} as const
export type Pic = keyof typeof PICS
export interface Word { t: string; pic?: Pic }
/** after = אחרי איזה משפט שואלים (0 = הראשון). opts[0] היא התשובה הנכונה. */
export interface Question { after: number; q: string; opts: Word[] }
/** שחקן בציור של הסיפור: x הוא המרחק מימין באחוזים, לפני הסיפור ואחרי כל משפט. null = לא רואים אותו */
export interface Actor { pic: Pic; bottom: number; h: number; x: (number | null)[] }
export interface PageContent { title: string; sounds: string[]; words: Word[]; story: string[]; questions: Question[]; scene?: Actor[] }
export interface ReadingPage extends PageContent { id: number; v: number; live: boolean; created: string }

export const tokens = (s: string) => s.split(/\s+/).filter(Boolean)
/** המילה כמו שאומרים אותה, בלי סימני פיסוק */
export const spoken = (w: string) => w.replace(/[.,!?:;"״”“()]/g, '').trim()
/** כל מה שצריך קול בדף. המקום ברשימה הוא מזהה ההקלטה. */
export const clipsOf = (p: PageContent) => [...new Set([...p.sounds, ...p.words.map((w) => w.t), ...p.story.flatMap(tokens).map(spoken), ...p.story, ...p.questions.map((q) => q.q)])].filter(Boolean)

const LIMITS = { sounds: 12, words: 40, story: 20, questions: 6 }
/** בודק ומנקה דף שהגיע מבחוץ. null = הדף לא תקין */
export function cleanPage(v: unknown): PageContent | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const text = (x: unknown, max: number) => (typeof x === 'string' ? x.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, max) : '')
  const list = (x: unknown, max: number): unknown[] => (Array.isArray(x) ? x.slice(0, max) : [])
  const word = (x: unknown): Word => {
    const w = (x ?? {}) as Word, t = text(w.t, 24)
    return typeof w.pic === 'string' && Object.hasOwn(PICS, w.pic) ? { t, pic: w.pic } : { t }
  }
  const once = <T>(a: T[], key: (x: T) => string) => a.filter((x, i) => key(x) && a.findIndex((y) => key(y) === key(x)) === i)
  const story = list(o.story, LIMITS.story).map((s) => text(s, 140)).filter(Boolean)
  const p: PageContent = {
    title: text(o.title, 60),
    sounds: once(list(o.sounds, LIMITS.sounds).map((s) => text(s, 10)), (s) => s),
    words: once(list(o.words, LIMITS.words).map(word), (w) => w.t),
    story,
    questions: list(o.questions, LIMITS.questions).map((x) => {
      const q = (x ?? {}) as Question
      return { after: Number.isInteger(q.after) ? Math.max(0, Math.min(story.length - 1, q.after)) : story.length - 1, q: text(q.q, 80), opts: once(list(q.opts, 3).map(word), (w) => w.t) }
    }).filter((q) => q.q && q.opts.length > 1 && story.length),
  }
  const scene = list(o.scene, 12) as Actor[]
  if (scene.length && scene.every((a) => a && Object.hasOwn(PICS, a.pic) && [a.bottom, a.h].every(Number.isFinite) && Array.isArray(a.x) && a.x.length === story.length + 1 && a.x.every((n) => n === null || Number.isFinite(n))))
    p.scene = scene.map(({ pic, bottom, h, x }) => ({ pic, bottom, h, x }))
  return p.title && (p.sounds.length > 1 || p.words.length > 3 || story.length) ? p : null
}

// ───────── מה נשמר על כל ילד ─────────
export type Kind = 's' | 'w' | 'h' | 'q' | 'end'
export interface ReadAnswer { page: number; kind: Kind; what: string; ok: boolean; day: string }
export const readKey = (page: number, kind: Kind, what: string) => `r${page}:${kind}:${what}`
export function parseRead(key: string, ok: boolean, day: string): ReadAnswer | null {
  const m = /^r(\d+):(s|w|h|q|end):(.+)$/.exec(key)
  return m && { page: Number(m[1]), kind: m[2] as Kind, what: m[3], ok, day }
}
export type Station = 'sounds' | 'words' | 'story'

export type Task =
  | { k: 'hear'; kind: 's' | 'w'; t: string; opts: string[] }
  | { k: 'pic'; t: string; right: Pic; opts: Pic[] }
  | { k: 'story'; n: number }
  | { k: 'q'; n: number; q: string; right: string; opts: Word[] }
export const PER_ROUND = 6

const bare = (s: string) => s.replace(/[^א-ת]/g, '')
const SAME: Record<string, string> = { 'ָ': 'ַ', 'ֲ': 'ַ', 'ֳ': 'ֹ', 'ֵ': 'ֶ', 'ֱ': 'ֶ', 'ע': 'א', 'ט': 'ת', 'ק': 'כ', 'ח': 'כ', 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' }
/** איך המילה נשמעת, בקירוב: קמץ ופתח זהים, וכך גם ט ו-ת. שתי מילים שנשמעות אותו דבר לא יופיעו יחד כתשובות לשמיעה. */
export const sound = (t: string) => t.normalize('NFD').replace(/([א-ת])([^א-ת]*)/g, (_, c: string, marks: string) => {
  const hard = c === 'ק' || ('בכפ'.includes(c) && marks.includes('ּ')) || (c === 'ו' && marks.includes('ּ'))
  return (SAME[c] ?? c) + (hard ? 'ּ' : '') + marks.replace(/ּ/g, '').replace(/./gu, (m) => SAME[m] ?? m)
})
/** כמה שתי מילים דומות לעין, כדי שהבחירה תדרוש לקרוא */
export function alike(a: string, b: string) {
  const x = bare(a), y = bare(b)
  let n = x.length === y.length ? 1 : 0
  for (let i = 0; i < Math.min(x.length, y.length); i++) n += (x[i] === y[i] ? 1 : 0) + (x.at(-1 - i) === y.at(-1 - i) ? 1 : 0)
  return n / Math.max(x.length, y.length, 1)
}
function shuffle<T>(a: T[], rand: () => number) {
  const r = [...a]
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [r[i], r[j]] = [r[j], r[i]] }
  return r
}

/** קודם מה שהיה קשה, אחר כך מה שעוד לא היה, ובסוף מה שנענה מזמן */
export function nextUp(all: string[], past: ReadAnswer[], n: number, rand: () => number = Math.random) {
  const last = new Map(past.map((a, i) => [a.what, { ok: a.ok, i }]))
  const rank = (t: string) => { const l = last.get(t); return !l ? 1 : l.ok ? 2 + l.i : 0 }
  return shuffle(all, rand).sort((a, b) => rank(a) - rank(b)).slice(0, n)
}

export function stationTasks(p: ReadingPage, s: Station, past: ReadAnswer[], rand: () => number = Math.random): Task[] {
  const mine = past.filter((a) => a.page === p.id)
  if (s === 'sounds') {
    return shuffle(nextUp(p.sounds, mine.filter((a) => a.kind === 's'), PER_ROUND, rand), rand)
      .map((t) => ({ k: 'hear', kind: 's', t, opts: shuffle([t, ...shuffle(p.sounds.filter((x) => sound(x) !== sound(t)), rand).slice(0, 3)], rand) }))
  }
  if (s === 'words') {
    const used = [...new Set(p.words.flatMap((w) => w.pic ?? []))]
    const pics = [...used, ...(Object.keys(PICS) as Pic[]).filter((x) => !used.includes(x) && x !== 'man' && x !== 'boy')]
    return shuffle(nextUp(p.words.map((w) => w.t), mine.filter((a) => a.kind === 'w'), PER_ROUND, rand), rand).map((t, i): Task => {
      const pic = p.words.find((w) => w.t === t)!.pic
      // מילה עם ציור: בערך שתיים מכל שלוש פעמים קוראים אותה בלי לשמוע
      if (pic && (i % 3 !== 2)) return { k: 'pic', t, right: pic, opts: shuffle([pic, ...shuffle(pics.slice(0, Math.max(5, used.length)).filter((x) => x !== pic), rand).slice(0, 2)], rand) }
      const near = shuffle(p.words.filter((w) => sound(w.t) !== sound(t)), rand).sort((a, b) => alike(b.t, t) - alike(a.t, t)).slice(0, 3).map((w) => w.t)
      return { k: 'hear', kind: 'w', t, opts: shuffle([t, ...near], rand) }
    })
  }
  return p.story.flatMap((_, n): Task[] => [{ k: 'story', n }, ...p.questions.flatMap((q, i): Task[] => (q.after === n ? [{ k: 'q', n: i, q: q.q, right: q.opts[0].t, opts: shuffle(q.opts, rand) }] : []))])
}
/** אילו תחנות יש בדף הזה */
export const stationsOf = (p: PageContent): Station[] => [...(p.sounds.length > 1 ? ['sounds' as const] : []), ...(p.words.length > 3 ? ['words' as const] : []), ...(p.story.length ? ['story' as const] : [])]
