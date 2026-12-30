// הרמות: אילו תרגילים מתאימים לכל שלב, ומתי מיומנות נחשבת "נוח לה".
export const ANIMALS = ['lady', 'cow', 'ele', 'duck'] as const
export type Animal = (typeof ANIMALS)[number]
export const STAGES = ['grade1', 'kinder', 'toddler', 'baby'] as const
export type Stage = (typeof STAGES)[number]
export const plays = (s: Stage) => s === 'grade1' || s === 'kinder'

export type Skill =
  | 'count5' | 'match5' | 'build5' | 'count' | 'match' | 'build' | 'to10' | 'vase' | 'before' | 'after'
  | 'sequence' | 'order' | 'compare' | 'eqneq' | 'bigger' | 'multi'

export const SKILL_NAMES: Record<Skill, string> = {
  count5: 'ספירה עד 5', match5: 'התאמת מספר לכמות עד 5', build5: 'לשים כמות בקופסה עד 5',
  count: 'ספירה עד 10', match: 'התאמת מספר לכמות עד 10', build: 'לשים כמות בקופסה עד 10',
  to10: 'כמה חסר עד 10', vase: 'לחלק כמות לשניים', before: 'מה בא לפני', after: 'מה בא אחרי',
  sequence: 'השלמת רצף מספרים', order: 'סידור מהקטן לגדול', compare: 'גדול, קטן, שווה',
  eqneq: 'שווה או לא שווה', bigger: 'הכי גדול והכי קטן', multi: 'גדולים וקטנים ממספר',
}
export const LADDER: Record<'grade1' | 'kinder', Skill[]> = {
  kinder: ['count5', 'match5', 'build5', 'count', 'match', 'build', 'after', 'before'],
  grade1: ['count', 'match', 'build', 'to10', 'before', 'after', 'vase', 'order', 'bigger', 'compare', 'eqneq', 'sequence', 'multi'],
}
export const ROUND = { kinder: 5, grade1: 7 }

/** 0 = עוד אין מספיק מידע, 1 = בתרגול, 2 = נוח לה */
export type Level = 0 | 1 | 2
export interface Answer { day: string; ok: boolean }

/** answers מהישן לחדש; ok = נכון בניסיון ראשון ובלי עזרה */
export function skillLevel(answers: Answer[]): Level {
  if (answers.length < 5) return 0
  const last = answers.slice(-5)
  if (last.filter((a) => a.ok).length < 3) return 1
  const days = new Map<string, boolean[]>()
  for (const a of answers) days.set(a.day, [...(days.get(a.day) ?? []), a.ok])
  // 4 מתוך 5 תשובות רצופות, בשני ימים שונים
  const good = [...days.values()].filter((oks) => oks.some((_, i) => i + 5 <= oks.length && oks.slice(i, i + 5).filter(Boolean).length >= 4))
  return good.length >= 2 ? 2 : 1
}

export type Levels = Partial<Record<Skill, Level>>

/** בוחר את התרגילים לסיבוב: רובם מהמיומנויות הבאות בתור, ומעט חזרה */
export function pickRound(stage: 'grade1' | 'kinder', levels: Levels, rand: () => number = Math.random): Skill[] {
  const ladder = LADDER[stage]
  const focus = ladder.filter((s) => (levels[s] ?? 0) < 2).slice(0, stage === 'grade1' ? 5 : 3)
  const known = ladder.filter((s) => levels[s] === 2)
  const review = known.length ? known : stage === 'grade1' ? ladder : focus
  const base = focus.length ? focus : ladder
  const any = (a: Skill[]) => a[Math.floor(rand() * a.length)]
  let next = 0
  return Array.from({ length: ROUND[stage] }, (_, i) => (i % 3 === 2 ? any(review) : base[next++ % base.length]))
}
