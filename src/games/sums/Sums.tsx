// חיבור וחיסור עד 10: אורזים פיקניק. בלי שעון ובלי ניקוד.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { answerOf, bringBack, factId, picFor, pickSums, sumKey, type Fact, type Pic, type SumAnswer, type Task } from '../../../shared/sums'
import { clipText, type Gender } from '../../../shared/phrases'
import type { Child } from '../../lib/api'
import { sfx } from '../../lib/audio'
import { PRAISE, preload, type Line } from '../../lib/voice'
import { Talker, usePlay } from '../../ui/kit'

const FRUITS = ['apple', 'strawberry', 'pear', 'grapes']
const fruit = (i: number) => `/art/${FRUITS[i % FRUITS.length]}.webp`
const CLIPS = ['plus', 'minus', 'equals', 'together', 'left', 'howmany', 'picnic', 'check', 'count2', 'pic', 'watch', 'done2', ...PRAISE, ...Array.from({ length: 11 }, (_, n) => `n${n}`)]

// תשובות מאז הטעינה האחרונה מהשרת, כדי שגם "עוד פיקניק" ימשיך מאותו מקום
let base: SumAnswer[] | undefined
let extra: SumAnswer[] = []
function history(c: Child) {
  if (base !== c.sums) { base = c.sums; extra = [] }
  return [...(c.sums ?? []), ...extra]
}

const ask = (f: Fact): Line => (f.op === '+' ? [f.a, 'plus', f.b, 'together'] : f.op === '-' ? [f.a, 'minus', f.b, 'left'] : [f.a, 'howmany', 'equals', f.a + f.b])
const whole = (f: Fact): Line => (f.op === '-' ? [f.a, 'minus', f.b, 'equals', f.a - f.b] : [f.a, 'plus', f.b, 'equals', f.a + f.b])
/** בבועה המספרים כתובים במילים, כדי שהתרגיל לא ייקרא מימין לשמאל */
const words = (l: Line, g: Gender) => l.map((x, i) => {
  if (typeof x !== 'number') return x === 'howmany' ? 'וְעוֹד כַּמָּה' : clipText(x, g)
  const end = l[i + 1] === 'together' || l[i + 1] === 'left' ? '.' : i === l.length - 1 ? (l.includes('howmany') ? '?' : '.') : ''
  return clipText(`n${x}`) + end
}).join(' ')

const fresh = (pic: Pic) => ({ start: pic, pic, help: false, moved: 0, lit: 0, val: null as number | null, miss: 0, right: false, guide: false, show: false, sleep: false })

export default function Sums() {
  const { child, tell, event, finish } = usePlay()
  const [tasks, setTasks] = useState<Task[]>(() => pickSums(history(child)))
  const [i, setI] = useState(0)
  const [s, setS] = useState(() => fresh(picFor(history(child), tasks[0].step)))
  const [line, setLine] = useState<Line>(() => ['picnic', ...ask(tasks[0].f)])
  const now = useRef(s)
  now.current = s
  const put = (x: Partial<typeof s>) => { now.current = { ...now.current, ...x }; setS(now.current) }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const last = useRef(0)
  const say = (l: Line) => { setLine(l); void tell(l) }

  const f = tasks[i].f, ans = answerOf(f), minus = f.op === '-', full = s.pic === 2
  useEffect(() => { preload(CLIPS, child); void tell(line); return () => clearTimeout(timer.current) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // המסגרת כולה היא כפתור אחד: קודם מוסיפים או מורידים, ואחר כך סופרים
  function touch() {
    const t = now.current, at = performance.now()
    if (t.right || t.sleep || t.pic < 2 || at - last.current < 280) return
    last.current = at
    if (t.moved < f.b) {
      const m = t.moved + 1
      put({ moved: m })
      sfx.tap()
      // סופרים רק את מה שזז. הסכום נשאר לילדים, חוץ מאשר אחרי שתי טעויות.
      if (f.op !== '?') void tell([t.guide && f.op === '+' ? f.a + m : m])
    } else if (t.lit < ans) { put({ lit: t.lit + 1 }); void tell([t.lit + 1]) }
  }

  function send() {
    const t = now.current
    if (t.val === null || t.right || t.sleep) return
    if (t.val === ans) {
      const a = { step: tasks[i].step, fact: factId(f), pic: t.start, help: t.help, miss: t.miss }
      extra.push({ ...a, day: new Date().toLocaleDateString('en-CA') })
      event({ type: 'answer', game: 'sums', key: sumKey(a), ok: !t.miss, n: t.miss })
      if (t.miss) setTasks(bringBack(tasks, i))
      put({ right: true, pic: 2, moved: f.b, lit: ans, show: false })
      sfx.ok()
      return say([PRAISE[i % PRAISE.length], ...whole(f)])
    }
    sfx.bad()
    const miss = t.miss + 1
    put({ miss, val: null, sleep: true, lit: 0, show: false })
    const wake = () => { timer.current = setTimeout(() => put({ sleep: false }), 1500) }
    if (miss === 1) { put({ pic: 2, moved: t.pic < 2 ? 0 : t.moved }); say(['check']); return wake() }
    put({ pic: 2, moved: 0, guide: true })
    if (miss === 2) { say(['count2']); return wake() }
    say(['watch'])
    const step = () => {
      const d = now.current
      if (d.moved < f.b) put({ moved: d.moved + 1 })
      else if (d.lit < ans) { put({ lit: d.lit + 1 }); void tell([d.lit + 1]) }
      else return put({ show: true, sleep: false })
      timer.current = setTimeout(step, 900)
    }
    timer.current = setTimeout(step, 1900)
  }

  function next() {
    if (i + 1 >= tasks.length) return finish(['done2'])
    const t = tasks[i + 1]
    setI(i + 1)
    put(fresh(picFor(history(child), t.step)))
    say(ask(t.f))
  }

  const box = <span className={`tile ${s.right ? 'ok' : 'q'}`}>{s.val ?? '?'}</span>
  const label = !full ? 'הציור' : s.moved < f.b ? (minus ? 'להוריד פרי אחד' : 'להוסיף פרי אחד') : 'לספור'
  return (
    <>
      <Packed total={tasks.length} at={i} done={i + (s.right ? 1 : 0)} />
      <Talker child={child} line={line} text={words(line, child.gender)} onTap={() => void tell(line)} />
      <div className="sums">
        <div className="sum-card">
          {s.pic === 0 ? <img src="/art/box.webp" alt="" className="shut" /> : (
            <button className="ten" dir="ltr" aria-label={label} onClick={touch}>
              {Array.from({ length: 10 }, (_, k) => {
                const gone = minus && k < f.a && k >= f.a - s.moved
                const added = !minus && k >= f.a && k < f.a + s.moved
                const on = k < f.a || added
                const due = full && !s.right && !s.sleep && s.moved < f.b && k === (minus ? f.a - s.moved - 1 : f.a + s.moved)
                const num = f.op === '?' ? (added && k - f.a < s.lit ? k - f.a + 1 : 0) : on && !gone && (k < s.lit || (s.guide && !minus)) ? k + 1 : 0
                return (
                  <span key={k} className={`${gone || added ? 'b' : on ? 'a' : ''} ${gone ? 'gone' : ''} ${due ? 'due' : ''}`}>
                    {on && <img src={fruit(i)} alt="" draggable={false} />}
                    {gone && <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M7 33 33 7" stroke="#1F5E9E" strokeWidth="4" strokeLinecap="round" /></svg>}
                    {num > 0 && <b>{num}</b>}
                  </span>
                )
              })}
            </button>
          )}
          <div className="tiles" dir="ltr">
            <span className="tile a">{f.a}</span>{minus ? '−' : '+'}
            {f.op === '?' ? <>{box}=<span className="tile">{f.a + f.b}</span></> : <><span className="tile b">{f.b}</span>={box}</>}
            {!full && !s.right && (
              <button className="bulb" aria-label="לראות את הציור" onClick={() => { put({ pic: 2, help: true }); say(['pic', ...ask(f)]) }}>
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.7c.6.5.8 1 .8 1.8h6c0-.8.2-1.3.8-1.8A6 6 0 0 0 12 3z" /></svg>
              </button>
            )}
          </div>
        </div>
        {s.right
          ? <button className="onward" onClick={next}>הָלְאָה<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12H4M10 6l-6 6 6 6" /></svg></button>
          : (
            <div className="pad" dir="ltr">
              {Array.from({ length: 11 }, (_, n) => (
                <button key={n} disabled={s.sleep} aria-pressed={s.val === n} className={`ans ${s.val === n ? 'sel' : ''} ${s.show && n === ans ? 'here' : ''}`} onClick={() => { put({ val: n }); void tell([n]) }}>{n}</button>
              ))}
              <button className="ans go" aria-label="סיימתי" disabled={s.val === null || s.sleep} onClick={send}>✓</button>
            </div>
          )}
      </div>
    </>
  )
}

/** במקום נקודות: הפירות שכבר נארזו */
function Packed({ total, at, done }: { total: number; at: number; done: number }) {
  const [el, set] = useState<HTMLElement | null>(null)
  useEffect(() => set(document.getElementById('dots')), [])
  return el && createPortal(<div className="packed" role="img" aria-label={`${done} מתוך ${total}`}>{Array.from({ length: total }, (_, k) => <span key={k} className={k < done ? 'on' : k === at ? 'now' : ''}>{k < done && <img src={fruit(k)} alt="" />}</span>)}</div>, el)
}
