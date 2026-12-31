// דף הקריאה באזור ההורים: מה הצליח, מה כדאי לקרוא שוב ומה ביקשו לשמוע
import { useEffect, useState } from 'react'
import { stationsOf, type Kind, type ReadingPage } from '../../shared/page'
import { api, type Child } from '../lib/api'

const times = (n: number, one: string) => (n === 1 ? one : n === 2 ? 'פעמיים' : `${n} פעמים`)

export default function ReadingReport({ c }: { c: Child }) {
  const [pages, setPages] = useState<ReadingPage[]>([])
  useEffect(() => { api<{ pages: ReadingPage[] }>('/read').then((r) => setPages(r.pages), () => {}) }, [])
  const all = c.reading ?? []
  const shown = pages.filter((p, i) => i === 0 || all.some((a) => a.page === p.id)).slice(0, 4)
  return (
    <>
      <h2>דף הקריאה</h2>
      {!pages.length && <p>עוד אין דף. מוסיפים אותו בעמוד הראשי של אזור ההורים.</p>}
      {shown.map((p) => {
        const mine = all.filter((a) => a.page === p.id), of = (k: Kind) => mine.filter((a) => a.kind === k)
        const score = (k: Kind) => { const l = of(k); return l.length ? `${l.filter((a) => a.ok).length} מתוך ${l.length} בניסיון ראשון` : 'עוד לא' }
        const reads = of('end').filter((a) => a.what === 'story').length
        const last = new Map(of('w').map((a) => [a.what, a.ok]))
        const again = [...last].filter(([, ok]) => !ok).map(([w]) => w)
        const heard = new Map<string, number>()
        for (const a of of('h')) heard.set(a.what, (heard.get(a.what) ?? 0) + 1)
        const st = stationsOf(p)
        return (
          <div className="sum-step" key={p.id}>
            <div><b>{p.title}</b></div>
            {st.includes('sounds') && <div className="line-item"><span>צלילים</span><span>{score('s')}</span></div>}
            {st.includes('words') && <div className="line-item"><span>מילים</span><span>{score('w')}</span></div>}
            {st.includes('story') && <div className="line-item"><span>סיפור</span><span>{reads ? `נקרא ${times(reads, 'פעם אחת')}` : 'עוד לא נקרא עד הסוף'}</span></div>}
            {again.length > 0 && <><h2>כדאי לקרוא שוב יחד</h2><div className="facts">{again.slice(0, 10).map((w) => <span key={w}>{w}</span>)}</div></>}
            {heard.size > 0 && <><h2>מילים שהושמעו בסיפור</h2><div className="facts">{[...heard].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([w, n]) => <span key={w}>{w} <small>{times(n, 'פעם אחת')}</small></span>)}</div></>}
          </div>
        )
      })}
      <p className="fine">המשחק לא מקשיב לקריאה עצמה. כדאי לשמוע את הסיפור בקול פעם אחת בשבוע.</p>
    </>
  )
}
