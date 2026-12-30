// חיבור וחיסור עד 10: סולם השלבים, כמה ציור מראים, ומה חוזר בסיבוב.
import { skillLevel, type Level } from './levels.ts'

/** '?' הוא תרגיל עם חלק חסר: a ועוד כמה זה a+b */
export interface Fact { op: '+' | '-' | '?'; a: number; b: number }
/** 2 = ציור מלא, 1 = רק המספר הראשון, 0 = בלי ציור */
export type Pic = 0 | 1 | 2
export interface SumAnswer { step: number; fact: string; pic: Pic; help: boolean; miss: number; day: string }

export const factId = (f: Fact) => `${f.a}${f.op}${f.b}`
export const answerOf = (f: Fact) => (f.op === '+' ? f.a + f.b : f.op === '-' ? f.a - f.b : f.b)

const plus = (...p: [number, number][]): Fact[] => p.map(([a, b]) => ({ op: '+', a, b }))
const minus = (...p: [number, number][]): Fact[] => p.map(([a, b]) => ({ op: '-', a, b }))
const to = (from: number, end: number) => Array.from({ length: end - from + 1 }, (_, i) => from + i)
const uniq = (fs: Fact[]) => [...new Map(fs.map((f) => [factId(f), f])).values()]
const tens: [number, number][] = [[7, 3], [3, 7], [6, 4], [4, 6]]

export const STEPS: { name: string; facts: Fact[]; idea: string }[] = [
  { name: 'חיבור עד 5', facts: to(1, 4).flatMap((a) => to(1, 5 - a).flatMap((b) => plus([a, b]))), idea: 'שמים 3 כפיות על השולחן ומוסיפים עוד 2. כמה יש ביחד? סופרים ובודקים.' },
  { name: 'חיסור עד 5', facts: to(2, 5).flatMap((a) => to(1, a - 1).flatMap((b) => minus([a, b]))), idea: 'שמים 5 ענבים בצלחת ואוכלים 2. כמה נשארו?' },
  { name: 'ועוד 1, ועוד 2', facts: uniq([1, 2].flatMap((b) => to(6 - b, 10 - b).flatMap((a) => plus([a, b], [b, a])))), idea: 'סופרים 6 מדרגות, עוצרים, ועולים עוד 2. על איזו מדרגה עומדים?' },
  { name: 'פחות 1, פחות 2', facts: to(6, 10).flatMap((a) => minus([a, 1], [a, 2])), idea: 'בונים מגדל מ-9 קוביות ומורידים 2 מלמעלה. כמה נשארו במגדל?' },
  { name: 'חמש ועוד קצת', facts: [...plus([5, 3], [5, 4], [5, 5], [3, 5], [4, 5]), ...to(6, 10).flatMap((a) => minus([a, 5])), ...minus([8, 3], [9, 4])], idea: 'מראים יד אחת פתוחה ועוד 3 אצבעות. כמה אצבעות? ואם סוגרים את היד הפתוחה?' },
  { name: 'זוגות שמשלימים ל-10', facts: [...plus(...tens), ...tens.map(([a, b]): Fact => ({ op: '?', a, b })), ...minus([10, 3], [10, 4], [10, 6], [10, 7], [10, 8], [10, 9])], idea: 'בתבנית ביצים עם 10 שקעים שמים 7 כפתורים. כמה שקעים נשארו ריקים?' },
  { name: 'כפולים, וכמעט כפולים', facts: plus([3, 3], [4, 4], [3, 4], [4, 3]), idea: 'שמים 4 גרביים בשורה, ומתחתן עוד 4. כמה ביחד? ואם מורידים אחת?' },
  { name: 'משפחות של תרגילים', facts: [...plus([3, 6], [6, 3]), ...minus([6, 3], [6, 4], [7, 3], [7, 4], [7, 6], [8, 4], [8, 6], [8, 7], [9, 3], [9, 6], [9, 7], [9, 8])], idea: 'סופרים יחד 7 כפתורים, מחביאים כמה מהם ביד ומשאירים 4 על השולחן. כמה מתחבאים?' },
  { name: 'הכול מעורבב', facts: to(0, 10).flatMap((a) => [...to(0, 10 - a).flatMap((b) => plus([a, b])), ...to(0, a).flatMap((b) => minus([a, b]))]), idea: 'אומרים תרגיל בדרך לבית הספר, והילדים ממציאים לו סיפור קצר עם חפצים.' },
]
export const SUM_ROUND = 6
/** כמה תשובות אחרונות נשמרות לכל שלב בחישוב */
export const KEEP = 40

// ───────── שמירה באירוע: s<שלב>:<תרגיל>:<ציור><עזרה> ─────────
export const sumKey = (x: Pick<SumAnswer, 'step' | 'fact' | 'pic' | 'help'>) => `s${x.step}:${x.fact}:${x.pic}${x.help ? 1 : 0}`
export function parseSum(key: string, miss: number, day: string): SumAnswer | null {
  const m = /^s([1-9]):(\d+[-+?]\d+):([012])([01])$/.exec(key)
  return m && { step: Number(m[1]), fact: m[2], pic: Number(m[3]) as Pic, help: m[4] === '1', miss, day }
}

// ───────── מצב הלמידה. all מהישן לחדש ─────────
/** פתר לבד: בלי ציור ובלי כפתור העזרה */
const alone = (x: SumAnswer) => x.pic === 0 && !x.help
export const kindOf = (x: SumAnswer) => (x.miss ? 'miss' : alone(x) ? 'alone' : 'pic')

export function stepLevel(all: SumAnswer[], step: number): Level {
  const mine = all.filter((x) => x.step === step)
  if (!mine.length) return 0
  return skillLevel(mine.filter(alone).map((x) => ({ day: x.day, ok: !x.miss }))) === 2 ? 2 : 1
}
export function currentStep(all: SumAnswer[]) {
  const i = STEPS.findIndex((_, k) => stepLevel(all, k + 1) < 2)
  return i < 0 ? STEPS.length : i + 1
}

/** כמה ציור להראות עכשיו: יורד אחרי 4 מתוך 5, וחוזר אחרי שני תרגילים קשים ברצף */
export function picFor(all: SumAnswer[], step: number): Pic {
  let pic: Pic = 2, last: boolean[] = [], hard = 0
  for (const x of all) {
    if (x.step !== step) continue
    hard = x.miss >= 2 ? hard + 1 : 0
    if (hard >= 2) { pic = 2; last = []; hard = 0; continue }
    last = [...last, !x.miss && !x.help].slice(-5)
    if (pic > 0 && last.filter(Boolean).length >= 4) { pic = (pic - 1) as Pic; last = [] }
  }
  return pic
}

/** תרגילים שעדיין קשים: לפחות שתי טעויות בשלוש הפעמים האחרונות, או טעות בפעם האחרונה */
export function hardFacts(all: SumAnswer[]): { step: number; fact: string }[] {
  const by = new Map<string, SumAnswer[]>()
  for (const x of all) { const l = by.get(x.fact) ?? []; by.delete(x.fact); by.set(x.fact, [...l, x].slice(-3)) }
  return [...by.values()].filter((l) => l.at(-1)!.miss || l.filter((x) => x.miss).length >= 2).map((l) => ({ step: l.at(-1)!.step, fact: l[0].fact })).reverse()
}

export interface Task { step: number; f: Fact }
/** ארבעה מהשלב הנוכחי, אחד לחזרה ואחד קל לסיום */
export function pickSums(all: SumAnswer[], rand: () => number = Math.random): Task[] {
  const cur = currentStep(all)
  const used = new Set<string>()
  let zeros = 0
  const take = (step: number, only?: (f: Fact) => boolean): Task => {
    const facts = STEPS[step - 1].facts
    const zero = (f: Fact) => f.a === 0 || f.b === 0
    const ok = facts.filter((f) => !used.has(factId(f)) && !(zeros && zero(f)))
    const best = only ? ok.filter(only) : []
    const from = best.length ? best : ok.length ? ok : facts
    const f = from[Math.floor(rand() * from.length)]
    used.add(factId(f))
    if (zero(f)) zeros++
    return { step, f }
  }
  // הקל לסיום נבחר ראשון, כדי שלא ייגמרו התרגילים הקלים
  const easy = take(1, (f) => f.b === 1)
  const hard = hardFacts(all).find((h) => h.step <= cur)
  const review = hard ? take(hard.step, (f) => factId(f) === hard.fact) : take(cur > 1 ? 1 + Math.floor(rand() * (cur - 1)) : 1)
  return [take(cur), take(cur), review, take(cur), take(cur), easy]
}

/** תרגיל שהיה קשה חוזר פעם אחת באותו סיבוב, במקום תרגיל אחר. הסיבוב לא מתארך. */
export function bringBack(tasks: Task[], i: number): Task[] {
  const at = Math.min(i + 2, tasks.length - 1)
  const id = factId(tasks[i].f)
  if (at <= i || tasks.some((t, k) => k !== i && factId(t.f) === id)) return tasks
  return tasks.map((t, k) => (k === at ? tasks[i] : t))
}
