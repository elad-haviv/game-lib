// בדיקה זמנית: האם זיהוי דיבור מבין קריאה איטית בעברית. נמחקת אחרי שמחליטים.
export const SENTENCES = [
  'הַכֶּלֶב רָץ בַּגַּן', 'אַבָּא קָנָה לֶחֶם', 'הַיַּלְדָּה אָכְלָה תַּפּוּחַ', 'הַדָּג שָׂחָה בַּיָּם', 'כּוֹבַע עַל הָרֹאשׁ',
  'הֶחָתוּל יָשַׁן עַל הַסַּפָּה', 'סַבְתָּא נָתְנָה לִי פֶּרַח', 'הַכַּדּוּר עָף מֵעַל הַגַּג', 'הַיֶּלֶד צָבַע בַּיִת גָּדוֹל', 'בַּלַּיְלָה יֵשׁ יָרֵחַ וְכוֹכָבִים',
]
/** wrong: מקומות המילים שההורה סימן כשגויות. null = עוד לא סומן. heard: null = הזיהוי נכשל */
export interface Reading { heard: string | null; wrong: number[] | null }
export interface Totals { right: number; rightHeard: number; wrong: number; wrongCaught: number; sentences: number }
export interface ReadingState { items: (Reading | null)[]; closed: boolean; totals: Totals }

export const wordsOf = (s: string) => s.split(/\s+/).filter(Boolean)
const FINAL: Record<string, string> = { ם: 'מ', ן: 'נ', ץ: 'צ', ף: 'פ', ך: 'כ' }
// אותיות שנשמעות אותו דבר נחשבות זהות: הזיהוי שומע צליל ולא כתיב
const SOUND: Record<string, string> = { ט: 'ת', ק: 'כ', ע: 'א' }
const plain = (s: string) => s.normalize('NFD').replace(/[\u0591-\u05BD\u05BF\u05C1-\u05C7]/g, '').replace(/[םןץףך]/g, (c) => FINAL[c]).replace(/[טקע]/g, (c) => SOUND[c])
const tokens = (s: string) => plain(s).split(/[^א-ת]+/).filter(Boolean)

/** אילו מילים מהמשפט נשמעו, לפי הסדר. הברות שנכתבו בנפרד מחוברות, ומילים שנדבקו מופרדות. */
export function heardWords(sentence: string, heard: string): boolean[] {
  const w = wordsOf(sentence).map((x) => tokens(x).join('')), t = tokens(heard)
  const memo = new Map<string, boolean[]>()
  const count = (a: boolean[]) => a.filter(Boolean).length
  const go = (i: number, j: number): boolean[] => {
    if (i >= w.length) return []
    if (j >= t.length) return w.slice(i).map(() => false)
    const k = `${i},${j}`, known = memo.get(k)
    if (known) return known
    const all = [[false, ...go(i + 1, j)], go(i, j + 1)]
    for (let a = 1; i + a <= w.length; a++) {
      const want = w.slice(i, i + a).join('')
      for (let b = 1, got = ''; j + b <= t.length; b++) {
        got += t[j + b - 1]
        if (got === want) all.push([...Array<boolean>(a).fill(true), ...go(i + a, j + b)])
        if (got.length >= want.length) break
      }
    }
    const best = all.reduce((x, y) => (count(y) > count(x) ? y : x))
    memo.set(k, best)
    return best
  }
  return go(0, 0)
}

export function totalsOf(items: (Reading | null)[]): Totals {
  const r: Totals = { right: 0, rightHeard: 0, wrong: 0, wrongCaught: 0, sentences: 0 }
  items.forEach((x, i) => {
    if (!x || x.heard === null || !x.wrong) return
    r.sentences++
    heardWords(SENTENCES[i], x.heard).forEach((ok, n) => {
      if (x.wrong!.includes(n)) { r.wrong++; if (!ok) r.wrongCaught++ } else { r.right++; if (ok) r.rightHeard++ }
    })
  })
  return r
}
