import { useEffect, useRef, useState } from 'react'
import { LADDER, pickRound } from '../../../shared/levels'
import { Talker, usePlay } from '../../ui/kit'
import Dots from '../../ui/Dots'
import { sfx } from '../../lib/audio'
import { PRAISE } from '../../lib/voice'
import { PAD, makeQuestion, type Item, type Q, type Visual } from './questions'

const Pic = ({ item }: { item: Item }) => <img src={`/art/${item}.webp`} alt="" draggable={false} />
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

// ───────── ציורי השאלה ─────────
// help 0: בלי עזרה, 1: רמז מצויר, 2: הדגמה מלאה

/** פריטים שאפשר לגעת בהם ולספור בקול */
function Items({ item, n, help }: { item: Item; n: number; help: number }) {
  const { tell } = usePlay()
  const [tapped, setTapped] = useState<number[]>([])
  const shown = help ? Array.from({ length: n }, (_, i) => i) : tapped
  return (
    <div className={`items n${n > 6 ? 3 : n > 4 ? 2 : 1}`}>
      {Array.from({ length: n }, (_, i) => {
        const k = shown.indexOf(i)
        return (
          <button key={i} aria-label="לספור" className={k >= 0 ? 'hit' : ''} onClick={() => { if (help || tapped.includes(i)) return; setTapped([...tapped, i]); void tell([tapped.length + 1]) }}>
            <Pic item={item} />{k >= 0 && <b>{k + 1}</b>}
          </button>
        )
      })}
    </div>
  )
}

function TenFrame({ cells, numbers }: { cells: boolean[]; numbers?: 'on' | 'off' }) {
  let k = 0
  return (
    <div className="frame" dir="ltr">
      {cells.map((on, i) => <span key={i} className={on ? 'on' : ''}>{numbers && (numbers === 'on') === on ? ++k : ''}</span>)}
    </div>
  )
}

/** ישר המספרים, רמז לשאלות של לפני, אחרי, גדול וקטן */
function NumberLine({ mark, goal }: { mark: number[]; goal?: number[] }) {
  return <div className="line" dir="ltr">{PAD.map((x) => <span key={x} className={mark.includes(Number(x)) ? 'mark' : goal?.includes(Number(x)) ? 'goal' : ''}>{x}</span>)}</div>
}

function VisualView({ v, help, answer }: { v: Visual; help: number; answer: string }) {
  const goal = help > 1 ? [Number(answer)] : undefined
  switch (v.t) {
    case 'items': return <Items item={v.item} n={v.n} help={help} />
    case 'frame': return <TenFrame cells={Array.from({ length: 10 }, (_, i) => i < v.n)} numbers={help ? 'off' : undefined} />
    case 'frames': return <div className="two" dir="ltr"><TenFrame cells={v.a} numbers={help ? 'on' : undefined} /><TenFrame cells={v.b} numbers={help ? 'on' : undefined} /></div>
    case 'compare': return (
      <div className="stack">
        <div className="pair-row" dir="ltr"><b>{v.a}</b><img src="/art/croc.webp" alt="" className={`croc ${help && v.a > v.b ? 'left' : ''}`} /><b>{v.b}</b></div>
        {help > 0 && <NumberLine mark={[v.a, v.b]} />}
      </div>
    )
    case 'neighbor': return (
      <div className="stack">
        <div className="pair-row" dir="ltr">{v.side === 'before' && <i>?</i>}<b>{v.n}</b>{v.side === 'after' && <i>?</i>}</div>
        {help > 0 && <NumberLine mark={[v.n]} goal={goal} />}
      </div>
    )
    case 'vases': return (
      <div className="stack">
        <div className="flowers">{Array.from({ length: v.total }, (_, i) => <span key={i} className={i < v.a ? 'used' : ''}><img src="/art/flower.webp" alt="" />{help > 0 && i >= v.a && <b>{i - v.a + 1}</b>}</span>)}</div>
        <div className="vases" dir="ltr">
          <span><img src="/art/vase.webp" alt="" /><b>{v.a}</b></span>
          <span><img src="/art/vase.webp" alt="" /><b>?</b></span>
        </div>
      </div>
    )
    case 'none': return help > 0 ? <NumberLine mark={[]} goal={goal} /> : null
  }
}

// ───────── סוגי התשובות ─────────
interface Mode<T> { q: Extract<Q, { mode: T }>; help: number; locked: boolean; answer: (ok: boolean) => void }

function Choice({ q, help, locked, answer }: Mode<'choice'>) {
  const [bad, setBad] = useState('')
  const [right, setRight] = useState(false)
  const pad = q.options.length > 4
  // ברמז לשאלת "הכי גדול" מסמנים על ישר המספרים את האפשרויות
  const v = q.visual
  return (
    <>
      <div className={`play-box ${v.t === 'none' ? 'short' : ''}`}>
        {v.t === 'none' ? (help ? <NumberLine mark={q.options.map(Number)} goal={help > 1 ? [Number(q.answer)] : undefined} /> : <div className="pair-row" dir="ltr">{q.options.map((o) => <b key={o}>{o}</b>)}</div>)
          : <VisualView v={v} help={help} answer={q.answer} />}
      </div>
      <div className={pad ? 'pad' : `choices c${q.options.length}`} dir="ltr">
        {q.options.map((o) => (
          <button key={o} disabled={locked} className={`ans ${right && o === q.answer ? 'right' : ''} ${bad === o ? 'bad' : ''} ${help > 1 && o === q.answer ? 'glow' : ''}`}
            onClick={() => {
              const ok = o === q.answer
              if (ok) setRight(true)
              else { setBad(o); setTimeout(() => setBad(''), 700) }
              answer(ok)
            }}>
            {o}{q.labels && <small dir="rtl">{q.labels[o]}</small>}
          </button>
        ))}
      </div>
    </>
  )
}

function Build({ q, help, locked, answer }: Mode<'build'>) {
  const { tell } = usePlay()
  const [n, setN] = useState(0)
  const set = (x: number) => { if (locked || x < 0 || x > 10) return; setN(x); sfx.tap(); if (x) void tell([x]) }
  return (
    <>
      <button className="play-box build" onClick={() => set(n + 1)} aria-label="להוסיף אחד לקופסה">
        <span className="target">{q.target}</span>
        <span className="built">{Array.from({ length: Math.max(n, help ? q.target : 0) }, (_, i) => <span key={i} className={i >= n ? 'shadow' : i >= q.target && help ? 'extra' : ''}><Pic item={q.item} />{help > 0 && <b>{i + 1}</b>}</span>)}</span>
        <img src="/art/box.webp" alt="" className="box" />
      </button>
      <div className="build-row" dir="ltr">
        <button className="ans" aria-label="להוריד אחד" disabled={locked || !n} onClick={() => set(n - 1)}>−</button>
        <button className="ans" aria-label="להוסיף אחד" disabled={locked || n >= 10} onClick={() => set(n + 1)}>+</button>
        <button className="ans go" aria-label="סיימתי" disabled={locked || !n} onClick={() => answer(n === q.target)}>✓</button>
      </div>
    </>
  )
}

function Sequence({ q, help, locked, answer }: Mode<'sequence'>) {
  const [filled, setFilled] = useState(q.hidden.map((h) => !h))
  const [bad, setBad] = useState('')
  const cur = filled.indexOf(false)
  return (
    <>
      <div className="play-box short"><div className="stack">
        <div className="seq" dir="ltr">{q.full.map((v, i) => <span key={i} className={`${i === cur ? 'cur' : ''} ${q.hidden[i] && filled[i] ? 'done' : ''}`}>{filled[i] ? v : i === cur ? '?' : ''}</span>)}</div>
        {help > 0 && <NumberLine mark={q.full.filter((_, i) => filled[i])} goal={help > 1 && cur >= 0 ? [q.full[cur]] : undefined} />}
      </div></div>
      <div className="pad" dir="ltr">
        {PAD.map((o) => (
          <button key={o} className={`ans ${bad === o ? 'bad' : ''} ${help > 1 && cur >= 0 && Number(o) === q.full[cur] ? 'glow' : ''}`} disabled={locked || cur < 0} onClick={() => {
            if (Number(o) !== q.full[cur]) { setBad(o); setTimeout(() => setBad(''), 700); return answer(false) }
            const f = filled.map((x, i) => x || i === cur)
            setFilled(f); sfx.tap()
            if (f.every(Boolean)) answer(true)
          }}>{o}</button>
        ))}
      </div>
    </>
  )
}

function Order({ q, help, locked, answer }: Mode<'order'>) {
  const sorted = [...q.nums].sort((a, b) => a - b)
  const [placed, setPlaced] = useState(0)
  const [bad, setBad] = useState(-1)
  return (
    <>
      <div className="play-box short"><div className="stack">
        <div className="seq four" dir="ltr">{sorted.map((v, i) => <span key={i} className={i === placed ? 'cur' : i < placed ? 'done' : ''}>{i < placed ? v : ''}</span>)}</div>
        {help > 0 && <NumberLine mark={q.nums} goal={help > 1 ? [sorted[placed]] : undefined} />}
      </div></div>
      <div className="choices c4" dir="ltr">
        {q.nums.map((v) => (
          <button key={v} className={`ans ${bad === v ? 'bad' : ''} ${help > 1 && v === sorted[placed] ? 'glow' : ''}`} style={{ visibility: sorted.indexOf(v) < placed ? 'hidden' : 'visible' }} disabled={locked} onClick={() => {
            if (v !== sorted[placed]) { setBad(v); setTimeout(() => setBad(-1), 700); return answer(false) }
            setPlaced(placed + 1); sfx.tap()
            if (placed + 1 === sorted.length) answer(true)
          }}>{v}</button>
        ))}
      </div>
    </>
  )
}

function Multi({ q, help, locked, answer }: Mode<'multi'>) {
  const [sel, setSel] = useState<number[]>([])
  const want = PAD.map(Number).filter((v) => (q.dir === 'gt' ? v > q.pivot : v < q.pivot))
  return (
    <>
      <div className="play-box short"><div className="stack">
        <div className="pair-row" dir="ltr"><b>{q.pivot}</b></div>
        {help > 0 && <NumberLine mark={[q.pivot]} goal={help > 1 ? want : undefined} />}
      </div></div>
      <div className="pad" dir="ltr">
        {PAD.map(Number).map((v) => <button key={v} disabled={locked || v === q.pivot} aria-pressed={sel.includes(v)} className={`ans ${sel.includes(v) ? 'sel' : ''} ${help > 1 && want.includes(v) ? 'glow' : ''}`} onClick={() => { sfx.tap(); setSel(sel.includes(v) ? sel.filter((x) => x !== v) : [...sel, v]) }}>{v}</button>)}
        <button className="ans go" aria-label="סיימתי" disabled={locked || !sel.length} onClick={() => {
          const ok = sel.length === want.length && sel.every((v) => want.includes(v))
          if (!ok) setSel(sel.filter((v) => want.includes(v))) // מה שנכון נשאר מסומן
          answer(ok)
        }}>✓</button>
      </div>
    </>
  )
}

// ───────── המשחק ─────────
export default function MathQuiz() {
  const { child, line, tell, event, finish } = usePlay()
  const stage = child.stage as 'kinder' | 'grade1'
  const [qs, setQs] = useState(() => pickRound(stage, child.skills).map((s) => makeQuestion(s, stage === 'kinder')))
  const [i, setI] = useState(0)
  const [miss, setMiss] = useState(0)
  const [locked, setLocked] = useState(false)
  const hard = useRef(0) // שאלות קשות ברצף
  const q = qs[i]
  useEffect(() => { void tell(q.line) }, [i]) // eslint-disable-line react-hooks/exhaustive-deps

  async function answer(ok: boolean) {
    if (locked) return
    if (!ok) {
      sfx.bad()
      const m = miss + 1
      setMiss(m)
      return void tell([m === 1 ? 'again' : m === 2 ? 'hint' : 'show'])
    }
    setLocked(true)
    sfx.ok()
    event({ type: 'answer', game: 'math', key: q.skill, ok: miss === 0 })
    hard.current = miss >= 2 ? hard.current + 1 : 0
    // שתי שאלות קשות ברצף: ההמשך עובר בשקט למשהו מוכר יותר
    if (hard.current >= 2) {
      hard.current = 0
      const easy = LADDER[stage].slice(0, 3)
      setQs(qs.map((x, k) => (k > i ? makeQuestion(easy[k % 3], stage === 'kinder') : x)))
    }
    await Promise.all([tell([PRAISE[i % PRAISE.length]]), wait(1300)])
    if (i + 1 >= qs.length) return finish()
    setMiss(0); setLocked(false); setI(i + 1)
  }

  const p = { help: Math.max(0, Math.min(2, miss - 1)), locked, answer: (ok: boolean) => void answer(ok) }
  return (
    <>
      <Dots total={qs.length} done={i + (locked ? 1 : 0)} />
      <Talker child={child} line={line} onTap={() => void tell(q.line)} />
      <div className="math" key={i}>
        {q.mode === 'choice' && <Choice q={q} {...p} />}
        {q.mode === 'build' && <Build q={q} {...p} />}
        {q.mode === 'sequence' && <Sequence q={q} {...p} />}
        {q.mode === 'order' && <Order q={q} {...p} />}
        {q.mode === 'multi' && <Multi q={q} {...p} />}
      </div>
    </>
  )
}
