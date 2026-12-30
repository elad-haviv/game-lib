// חיבור וחיסור באזור ההורים: מה נפתר לבד, מה עם ציור ומה עדיין קשה
import type { Child } from '../lib/api'
import { STEPS, currentStep, hardFacts, kindOf, stepLevel } from '../../shared/sums'

const TAGS = ['עוד לא', 'בתרגול', 'נוח']
const KINDS = [['alone', 'לבד'], ['pic', 'עם ציור'], ['miss', 'אחרי טעות']] as const
const show = (fact: string) => { const [, a, op, b] = /^(\d+)(.)(\d+)$/.exec(fact)!; return op === '?' ? `${a} + ? = ${Number(a) + Number(b)}` : `${a} ${op === '-' ? '−' : '+'} ${b}` }

export default function SumsReport({ c }: { c: Child }) {
  const all = c.sums ?? []
  const hard = hardFacts(all).slice(0, 6)
  return (
    <>
      <h2>חיבור וחיסור</h2>
      <div className="legend">{KINDS.map(([k, t]) => <span key={k}><i className={`k-${k}`} />{t}</span>)}</div>
      {STEPS.map((s, i) => {
        const lv = stepLevel(all, i + 1)
        const kinds = all.filter((x) => x.step === i + 1).map(kindOf)
        const n = KINDS.map(([k, t]) => ({ k, t, n: kinds.filter((x) => x === k).length }))
        return (
          <div className="sum-step" key={s.name}>
            <div><span>{s.name}</span><span className={`tag lv${lv}`}>{TAGS[lv]}</span></div>
            {kinds.length > 0 && <><div className="bar" aria-hidden="true">{n.map((x) => x.n > 0 && <i key={x.k} className={`k-${x.k}`} style={{ flex: x.n }} />)}</div>
              <small>{n.map((x) => `${x.n} ${x.t}`).join(', ')}</small></>}
          </div>
        )
      })}
      <p className="fine">לכל שלב נספרים 40 התרגילים האחרונים. ״נוח״ אומר שלפחות 4 מתוך 5 תרגילים נפתרו בלי ציור ובניסיון ראשון, בשני ימים שונים.</p>
      {hard.length > 0 && <><h2>עדיין קשה</h2><div className="facts">{hard.map((h) => <span key={h.fact} dir="ltr">{show(h.fact)}</span>)}</div></>}
      <h2>רעיון לחיבור וחיסור בבית</h2>
      <p className="sum">{STEPS[currentStep(all) - 1].idea}</p>
    </>
  )
}
