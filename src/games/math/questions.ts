// מחולל השאלות. כל מיומנות מ-shared/levels.ts מקבלת כאן שאלה אקראית.
import type { Skill } from '../../../shared/levels'
import type { Line } from '../../lib/voice'

export type Rand = () => number
export const ITEMS = ['fish', 'apple', 'grapes', 'pear', 'star', 'balloon', 'butterfly', 'strawberry'] as const
export type Item = (typeof ITEMS)[number]
export const PAD = Array.from({ length: 11 }, (_, i) => String(i))

export type Visual =
  | { t: 'items'; item: Item; n: number }
  | { t: 'frame'; n: number }
  | { t: 'frames'; a: boolean[]; b: boolean[] }
  | { t: 'compare'; a: number; b: number }
  | { t: 'neighbor'; n: number; side: 'before' | 'after' }
  | { t: 'vases'; total: number; a: number }
  | { t: 'none' }
export type Q = { skill: Skill; line: Line } & (
  | { mode: 'choice'; visual: Visual; options: string[]; answer: string; labels?: Record<string, string> }
  | { mode: 'build'; target: number; item: Item }
  | { mode: 'sequence'; full: number[]; hidden: boolean[] }
  | { mode: 'order'; nums: number[] }
  | { mode: 'multi'; pivot: number; dir: 'gt' | 'lt' }
)

export function makeQuestion(skill: Skill, kinder: boolean, rand: Rand = Math.random): Q {
  const rnd = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1))
  const pick = <T,>(a: readonly T[]): T => a[rnd(0, a.length - 1)]
  const shuffle = <T,>(arr: readonly T[]): T[] => {
    const a = [...arr]
    for (let i = a.length - 1; i > 0; i--) { const j = rnd(0, i); [a[i], a[j]] = [a[j], a[i]] }
    return a
  }
  // שלוש תשובות קרובות זו לזו, מהקטנה לגדולה
  const near = (n: number, lo = 0, hi = 10) => {
    const others = shuffle([n - 2, n - 1, n + 1, n + 2].filter((x) => x >= lo && x <= hi)).slice(0, 2)
    return [n, ...others].sort((a, b) => a - b).map(String)
  }
  const cells = (n: number) => { const on = shuffle(PAD.slice(0, 10).map(Number)).slice(0, n); return Array.from({ length: 10 }, (_, i) => on.includes(i)) }
  const item = pick(ITEMS)

  switch (skill) {
    case 'count5': { const n = rnd(1, 5); return { skill, line: ['count'], mode: 'choice', visual: { t: 'items', item, n }, options: near(n, 1, 6), answer: String(n) } }
    case 'match5': { const n = rnd(1, 5); return { skill, line: ['match'], mode: 'choice', visual: { t: 'items', item, n }, options: near(n, 1, 6), answer: String(n) } }
    case 'build5': { const n = rnd(1, 5); return { skill, line: ['build', n], mode: 'build', target: n, item } }
    case 'count': { const n = rnd(kinder ? 4 : 1, 10); return { skill, line: ['count'], mode: 'choice', visual: { t: 'items', item, n }, options: kinder ? near(n) : PAD, answer: String(n) } }
    case 'match': { const n = rnd(2, 10); return { skill, line: ['match'], mode: 'choice', visual: { t: 'items', item, n }, options: near(n), answer: String(n) } }
    case 'build': { const n = rnd(kinder ? 4 : 1, 10); return { skill, line: ['build', n], mode: 'build', target: n, item } }
    case 'to10': { const n = rnd(1, 9); return { skill, line: ['to10'], mode: 'choice', visual: { t: 'frame', n }, options: PAD, answer: String(10 - n) } }
    case 'vase': { const total = rnd(5, 10), a = rnd(0, total); return { skill, line: ['vase'], mode: 'choice', visual: { t: 'vases', total, a }, options: PAD, answer: String(total - a) } }
    case 'before': { const n = rnd(1, 10); return { skill, line: ['before', n], mode: 'choice', visual: { t: 'neighbor', n, side: 'before' }, options: kinder ? near(n - 1) : PAD, answer: String(n - 1) } }
    case 'after': { const n = rnd(0, 9); return { skill, line: ['after', n], mode: 'choice', visual: { t: 'neighbor', n, side: 'after' }, options: kinder ? near(n + 1) : PAD, answer: String(n + 1) } }
    case 'sequence': {
      const asc = rand() < 0.6, start = asc ? rnd(0, 4) : rnd(6, 10)
      const full = Array.from({ length: 7 }, (_, i) => (asc ? start + i : start - i))
      const seen = shuffle([0, 1, 2, 3, 4, 5, 6]).slice(0, 3)
      return { skill, line: ['sequence'], mode: 'sequence', full, hidden: full.map((_, i) => !seen.includes(i)) }
    }
    case 'order': return { skill, line: ['order'], mode: 'order', nums: shuffle(PAD.map(Number)).slice(0, 4) }
    case 'compare': {
      const a = rnd(0, 10), b = rand() < 0.25 ? a : rnd(0, 10)
      return { skill, line: ['compare'], mode: 'choice', visual: { t: 'compare', a, b }, options: ['<', '=', '>'], answer: a < b ? '<' : a > b ? '>' : '=' }
    }
    case 'eqneq': {
      const a = rnd(3, 9), b = rand() < 0.5 ? a : Math.min(10, a + pick([-2, -1, 1]))
      return { skill, line: ['eqneq'], mode: 'choice', visual: { t: 'frames', a: cells(a), b: cells(b) }, options: ['=', '≠'], answer: a === b ? '=' : '≠', labels: { '=': 'שָׁוֶה', '≠': 'לֹא שָׁוֶה' } }
    }
    case 'bigger': {
      const nums = shuffle(PAD.map(Number)).slice(0, 3), big = rand() < 0.5
      return { skill, line: [big ? 'biggest' : 'smallest'], mode: 'choice', visual: { t: 'none' }, options: nums.map(String), answer: String(big ? Math.max(...nums) : Math.min(...nums)) }
    }
    case 'multi': { const pivot = rnd(2, 8), dir = pick(['gt', 'lt'] as const); return { skill, line: [dir === 'gt' ? 'more' : 'less', pivot], mode: 'multi', pivot, dir } }
  }
}
