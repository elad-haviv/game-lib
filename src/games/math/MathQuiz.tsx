import { useRef, useState } from 'react'

// ───────── עזרי אקראיות ─────────
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1))
const pick = <T,>(arr: T[]): T => arr[rnd(0, arr.length - 1)]
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(0, i)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const ITEMS = [
  { e: '🐟', name: 'דגים' },
  { e: '🍎', name: 'תפוחים' },
  { e: '🍇', name: 'אשכולות ענבים' },
  { e: '🍐', name: 'אגסים' },
  { e: '⭐', name: 'כוכבים' },
  { e: '🎈', name: 'בלונים' },
  { e: '🦋', name: 'פרפרים' },
  { e: '🍓', name: 'תותים' },
]
const PAD = Array.from({ length: 11 }, (_, i) => String(i))
const PRAISE = ['כל הכבוד!', 'מעולה!', 'יופי!', 'נהדר!', 'אלופים!']

// ───────── סוגי שאלות ─────────
type Visual =
  | { t: 'items'; item: string; n: number }
  | { t: 'frame'; n: number }
  | { t: 'frames'; a: boolean[]; b: boolean[] }
  | { t: 'compare'; a: number; b: number }
  | { t: 'neighbor'; n: number; side: 'before' | 'after' }
  | { t: 'vases'; total: number; a: number }
  | { t: 'none' }

type Q =
  | { mode: 'choice'; prompt: string; visual: Visual; options: string[]; answer: string; labels?: Record<string, string>; hint?: string; big?: boolean }
  | { mode: 'build'; prompt: string; target: number; item: string }
  | { mode: 'sequence'; prompt: string; full: number[]; hidden: boolean[] }
  | { mode: 'order'; prompt: string; nums: number[] }
  | { mode: 'multi'; prompt: string; pivot: number; dir: 'gt' | 'lt' }

type Kind =
  | 'count' | 'circle' | 'build' | 'to10' | 'vase' | 'before' | 'after'
  | 'sequence' | 'order' | 'compare' | 'eqneq' | 'bigger' | 'multi'

function randomCells(n: number): boolean[] {
  const idx = shuffle(Array.from({ length: 10 }, (_, i) => i)).slice(0, n)
  return Array.from({ length: 10 }, (_, i) => idx.includes(i))
}

const GEN: Record<Kind, () => Q> = {
  count() {
    const it = pick(ITEMS)
    const n = rnd(1, 10)
    return { mode: 'choice', prompt: `כמה ${it.name} יש?`, visual: { t: 'items', item: it.e, n }, options: PAD, answer: String(n) }
  },
  circle() {
    const it = pick(ITEMS)
    const n = rnd(2, 10)
    const near = shuffle([n - 2, n - 1, n + 1, n + 2].filter((x) => x >= 0 && x <= 10)).slice(0, 2)
    return {
      mode: 'choice', big: true, prompt: 'איזה מספר מתאים לכמות?',
      visual: { t: 'items', item: it.e, n }, options: shuffle([n, ...near]).map(String), answer: String(n),
    }
  },
  build() {
    const it = pick(ITEMS)
    const target = rnd(1, 10)
    return { mode: 'build', prompt: `שימו ${target} ${it.name} בקופסה`, target, item: it.e }
  },
  to10() {
    const n = rnd(1, 9)
    return { mode: 'choice', prompt: 'כמה חסר כדי להגיע ל-10?', visual: { t: 'frame', n }, options: PAD, answer: String(10 - n) }
  },
  vase() {
    const total = rnd(5, 10)
    const a = rnd(0, total)
    return {
      mode: 'choice', prompt: `יש ${total} פרחים. בכד אחד ${a}. כמה בכד השני?`,
      visual: { t: 'vases', total, a }, options: PAD, answer: String(total - a),
    }
  },
  before() {
    const n = rnd(1, 10)
    return { mode: 'choice', prompt: `מי בא לפני ${n}?`, visual: { t: 'neighbor', n, side: 'before' }, options: PAD, answer: String(n - 1) }
  },
  after() {
    const n = rnd(0, 9)
    return { mode: 'choice', prompt: `מי בא אחרי ${n}?`, visual: { t: 'neighbor', n, side: 'after' }, options: PAD, answer: String(n + 1) }
  },
  sequence() {
    const asc = Math.random() < 0.6
    const start = asc ? rnd(0, 4) : rnd(6, 10)
    const full = Array.from({ length: 7 }, (_, i) => (asc ? start + i : start - i))
    const visible = shuffle([0, 1, 2, 3, 4, 5, 6]).slice(0, 3)
    return { mode: 'sequence', prompt: 'השלימו את המספרים החסרים', full, hidden: full.map((_, i) => !visible.includes(i)) }
  },
  order() {
    const nums = shuffle(PAD.map(Number)).slice(0, 4)
    return { mode: 'order', prompt: 'סדרו מהקטן לגדול', nums }
  },
  compare() {
    const a = rnd(0, 10)
    const b = Math.random() < 0.25 ? a : rnd(0, 10)
    return {
      mode: 'choice', big: true, prompt: 'איזה סימן מתאים?', visual: { t: 'compare', a, b },
      options: ['<', '=', '>'], answer: a < b ? '<' : a > b ? '>' : '=',
      hint: '🐊 הפה הפתוח פונה אל המספר הגדול',
    }
  },
  eqneq() {
    const a = rnd(3, 9)
    const b = Math.random() < 0.5 ? a : Math.min(10, Math.max(1, a + pick([-2, -1, 1])))
    return {
      mode: 'choice', big: true, prompt: 'שווה או לא שווה?', visual: { t: 'frames', a: randomCells(a), b: randomCells(b) },
      options: ['=', '≠'], answer: a === b ? '=' : '≠', labels: { '=': 'שווה', '≠': 'לא שווה' },
    }
  },
  bigger() {
    const nums = shuffle(PAD.map(Number)).slice(0, 3)
    const big = Math.random() < 0.5
    return {
      mode: 'choice', big: true, prompt: big ? 'איזה מספר הכי גדול?' : 'איזה מספר הכי קטן?', visual: { t: 'none' },
      options: nums.map(String), answer: String(big ? Math.max(...nums) : Math.min(...nums)),
    }
  },
  multi() {
    const pivot = rnd(2, 8)
    const dir = pick(['gt', 'lt'] as const)
    return { mode: 'multi', prompt: `סמנו את כל המספרים ${dir === 'gt' ? 'הגדולים' : 'הקטנים'} מ-${pivot}`, pivot, dir }
  },
}

const TOPICS: { id: string; title: string; emoji: string; kinds: Kind[] }[] = [
  { id: 'count', title: 'כמה יש?', emoji: '🐟', kinds: ['count', 'circle'] },
  { id: 'build', title: 'שימו בקופסה', emoji: '📦', kinds: ['build'] },
  { id: 'ten', title: 'משלימים ל-10', emoji: '🔟', kinds: ['to10', 'vase'] },
  { id: 'near', title: 'לפני ואחרי', emoji: '👈', kinds: ['before', 'after'] },
  { id: 'line', title: 'ישר המספרים', emoji: '🔢', kinds: ['sequence', 'order'] },
  { id: 'cmp', title: 'גדול, קטן, שווה', emoji: '🐊', kinds: ['compare', 'eqneq', 'bigger', 'multi'] },
]
const ALL_KINDS = Object.keys(GEN) as Kind[]

function makeRound(kinds: Kind[] | null): Q[] {
  if (!kinds) return shuffle(ALL_KINDS).slice(0, 10).map((k) => GEN[k]())
  return Array.from({ length: 8 }, (_, i) => GEN[kinds[i % kinds.length]]())
}

// טקסט להקראה: "ל-10" → "ל 10" כדי שההקראה לא תאמר "מינוס"
const sayable = (t: string) => t.replace(/-(?=\d)/g, ' ').replace(/[?!.]/g, '')

let audio: AudioContext | null = null
function tone(notes: [number, number][], type: OscillatorType = 'sine', vol = 0.18) {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume()
    let t = audio.currentTime
    for (const [freq, dur] of notes) {
      const o = audio.createOscillator()
      const g = audio.createGain()
      o.type = type
      o.frequency.value = freq
      g.gain.setValueAtTime(vol, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + dur)
      o.connect(g).connect(audio.destination)
      o.start(t)
      o.stop(t + dur)
      t += dur * 0.8
    }
  } catch { /* אין שמע */ }
}
const sfx = {
  tap: () => tone([[660, 0.06]], 'triangle', 0.08),
  ok: () => tone([[523, 0.12], [659, 0.12], [784, 0.22]]),
  bad: () => tone([[220, 0.18]], 'triangle', 0.12),
  win: () => tone([[523, 0.14], [659, 0.14], [784, 0.14], [1047, 0.4]]),
}

function speak(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(sayable(text))
    u.lang = 'he-IL'
    u.rate = 0.9
    speechSynthesis.cancel()
    speechSynthesis.speak(u)
  } catch { /* אין הקראה בדפדפן הזה */ }
}

// ───────── רכיבי תצוגה ─────────
function TenFrame({ cells, ghost }: { cells: boolean[]; ghost?: boolean }) {
  return (
    <div className="mq-frame" dir="ltr">
      {cells.map((on, i) => (
        <div key={i} className="mq-frame-cell">{on ? <span className="mq-dot" /> : ghost ? <span className="mq-dot ghost" /> : null}</div>
      ))}
    </div>
  )
}

function VisualView({ v }: { v: Visual }) {
  switch (v.t) {
    case 'items':
      return (
        <div className="mq-box">
          <div className={`mq-items ${v.n > 5 ? 'two' : ''}`}>{Array.from({ length: v.n }, (_, i) => <span key={i} className="mq-item">{v.item}</span>)}</div>
        </div>
      )
    case 'frame':
      return <div className="mq-box"><TenFrame cells={Array.from({ length: 10 }, (_, i) => i < v.n)} ghost /></div>
    case 'frames':
      return (
        <div className="mq-frames" dir="ltr">
          <TenFrame cells={v.a} />
          <span className="mq-q">?</span>
          <TenFrame cells={v.b} />
        </div>
      )
    case 'compare':
      return (
        <div className="mq-compare" dir="ltr">
          <span className="mq-num">{v.a}</span>
          <span className="mq-q">?</span>
          <span className="mq-num">{v.b}</span>
        </div>
      )
    case 'neighbor':
      return (
        <div className="mq-compare" dir="ltr">
          {v.side === 'before' && <span className="mq-q">?</span>}
          <span className="mq-num">{v.n}</span>
          {v.side === 'after' && <span className="mq-q">?</span>}
        </div>
      )
    case 'vases':
      return (
        <div className="mq-box mq-vases">
          <div className="mq-flowers">{Array.from({ length: v.total }, (_, i) => <span key={i} className={i < v.a ? 'used' : ''}>🌹</span>)}</div>
          <div className="mq-vase-row">
            <div className="mq-vase">
              <div className="mq-vase-in">{v.a === 0 ? <b>0</b> : Array.from({ length: v.a }, (_, i) => <span key={i}>🌹</span>)}</div>
              <span className="mq-vase-emoji">🏺</span>
            </div>
            <div className="mq-vase">
              <div className="mq-vase-in"><span className="mq-q small">?</span></div>
              <span className="mq-vase-emoji">🏺</span>
            </div>
          </div>
        </div>
      )
    default:
      return null
  }
}

interface ModeProps<T> { q: T; locked: boolean; onAnswer: (ok: boolean, msg?: string) => void }

function Choice({ q, locked, onAnswer }: ModeProps<Extract<Q, { mode: 'choice' }>>) {
  const [wrong, setWrong] = useState<string[]>([])
  const [right, setRight] = useState(false)
  return (
    <>
      <VisualView v={q.visual} />
      {q.hint && <div className="mq-tip">{q.hint}</div>}
      <div className={q.big ? 'mq-choices' : 'mq-pad'} dir="ltr">
        {q.options.map((o) => (
          <button
            key={o}
            disabled={locked || wrong.includes(o)}
            className={`mq-btn ${wrong.includes(o) ? 'wrong' : ''} ${right && o === q.answer ? 'right' : ''}`}
            onClick={() => {
              const ok = o === q.answer
              if (ok) setRight(true)
              else setWrong((w) => [...w, o])
              onAnswer(ok)
            }}
          >
            <span>{o}</span>
            {q.labels && <small dir="rtl">{q.labels[o]}</small>}
          </button>
        ))}
      </div>
    </>
  )
}

function Build({ q, locked, onAnswer }: ModeProps<Extract<Q, { mode: 'build' }>>) {
  const [n, setN] = useState(0)
  return (
    <>
      <div className="mq-box mq-build" onClick={() => { if (!locked && n < 10) { sfx.tap(); setN(n + 1) } }}>
        {n === 0 && <span className="mq-hint">👆 געו כאן כדי להוסיף {q.item}</span>}
        {n > 0 && <div className={`mq-items ${n > 5 ? 'two' : ''}`}>{Array.from({ length: n }, (_, i) => <span key={i} className="mq-item pop">{q.item}</span>)}</div>}
      </div>
      <div className="mq-actions">
        <button className="mq-act add" disabled={locked || n >= 10} onClick={() => { sfx.tap(); setN(n + 1) }}>➕</button>
        <button className="mq-act remove" disabled={locked || n === 0} onClick={() => setN(n - 1)}>➖</button>
        <button className="mq-act check" disabled={locked || n === 0} onClick={() => onAnswer(n === q.target, n < q.target ? 'חסר עוד, ספרו שוב' : 'יש יותר מדי, ספרו שוב')}>✔ בדיקה</button>
      </div>
    </>
  )
}

function Sequence({ q, locked, onAnswer }: ModeProps<Extract<Q, { mode: 'sequence' }>>) {
  const [filled, setFilled] = useState<boolean[]>(q.hidden.map((h) => !h))
  const cur = filled.indexOf(false)
  return (
    <>
      <div className="mq-seq" dir="ltr">
        {q.full.map((v, i) => (
          <span key={i} className={`mq-seq-cell ${i === cur ? 'cur' : ''} ${q.hidden[i] && filled[i] ? 'done' : ''}`}>
            {filled[i] ? v : i === cur ? '?' : ''}
          </span>
        ))}
      </div>
      <div className="mq-pad" dir="ltr">
        {PAD.map((o) => (
          <button
            key={o}
            className="mq-btn"
            disabled={locked || cur < 0}
            onClick={() => {
              if (Number(o) !== q.full[cur]) return onAnswer(false)
              const nf = filled.map((f, i) => f || i === cur)
              setFilled(nf)
              if (nf.every(Boolean)) onAnswer(true)
            }}
          >
            <span>{o}</span>
          </button>
        ))}
      </div>
    </>
  )
}

function Order({ q, locked, onAnswer }: ModeProps<Extract<Q, { mode: 'order' }>>) {
  const sorted = [...q.nums].sort((a, b) => a - b)
  const [placed, setPlaced] = useState(0)
  return (
    <>
      <div className="mq-seq" dir="ltr">
        {sorted.map((v, i) => (
          <span key={i} className={`mq-seq-cell wide ${i === placed ? 'cur' : ''} ${i < placed ? 'done' : ''}`}>{i < placed ? v : ''}</span>
        ))}
      </div>
      <div className="mq-order-hint" dir="ltr"><span>קטן</span><span>➜</span><span>גדול</span></div>
      <div className="mq-choices" dir="ltr">
        {q.nums.map((v) => {
          const used = sorted.indexOf(v) < placed
          return (
            <button
              key={v}
              className="mq-btn"
              style={{ visibility: used ? 'hidden' : 'visible' }}
              disabled={locked}
              onClick={() => {
                if (v !== sorted[placed]) return onAnswer(false)
                setPlaced(placed + 1)
                if (placed + 1 === sorted.length) onAnswer(true)
              }}
            >
              <span>{v}</span>
            </button>
          )
        })}
      </div>
    </>
  )
}

function Multi({ q, locked, onAnswer }: ModeProps<Extract<Q, { mode: 'multi' }>>) {
  const [sel, setSel] = useState<number[]>([])
  const [bad, setBad] = useState<number[]>([])
  const want = (v: number) => (q.dir === 'gt' ? v > q.pivot : v < q.pivot)
  return (
    <>
      <div className="mq-pad" dir="ltr">
        {PAD.map(Number).map((v) => (
          <button
            key={v}
            disabled={locked || v === q.pivot}
            className={`mq-btn ${bad.includes(v) ? 'bad' : sel.includes(v) ? 'sel' : ''} ${v === q.pivot ? 'pivot' : ''}`}
            onClick={() => setSel((s) => (s.includes(v) ? s.filter((x) => x !== v) : [...s, v]))}
          >
            <span>{v}</span>
          </button>
        ))}
      </div>
      <div className="mq-actions">
        <button
          className="mq-act check"
          disabled={locked || sel.length === 0}
          onClick={() => {
            const extra = sel.filter((v) => !want(v))
            const missing = PAD.map(Number).filter((v) => want(v) && !sel.includes(v))
            if (!extra.length && !missing.length) return onAnswer(true)
            if (extra.length) {
              setBad(extra)
              setTimeout(() => { setSel((s) => s.filter((v) => want(v))); setBad([]) }, 700)
            }
            onAnswer(false, extra.length ? 'המספרים באדום לא מתאימים' : 'חסרים עוד מספרים')
          }}
        >
          ✔ בדיקה
        </button>
      </div>
    </>
  )
}

// ───────── המשחק ─────────
export default function MathQuiz() {
  const [round, setRound] = useState<{ kinds: Kind[] | null; qs: Q[] } | null>(null)
  const [idx, setIdx] = useState(0)
  const [stars, setStars] = useState(0)
  const [feedback, setFeedback] = useState<'ok' | 'bad' | null>(null)
  const [praise, setPraise] = useState('')
  const [oops, setOops] = useState('')
  const firstTry = useRef(true)
  const oopsTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  function start(kinds: Kind[] | null) {
    const qs = makeRound(kinds)
    setRound({ kinds, qs })
    speak(qs[0].prompt)
    setIdx(0)
    setStars(0)
    setFeedback(null)
    firstTry.current = true
  }

  function onAnswer(ok: boolean, msg = 'נסו שוב 💪') {
    if (feedback === 'ok' || !round) return
    if (ok) {
      if (firstTry.current) setStars((s) => s + 1)
      setPraise(pick(PRAISE))
      setFeedback('ok')
      setOops('')
      sfx.ok()
      setTimeout(() => {
        setFeedback(null)
        firstTry.current = true
        const next = idx + 1
        setIdx(next)
        if (next < round.qs.length) speak(round.qs[next].prompt)
        else sfx.win()
      }, 1200)
    } else {
      firstTry.current = false
      setFeedback('bad')
      setOops(msg)
      clearTimeout(oopsTimer.current)
      oopsTimer.current = setTimeout(() => setOops(''), 2200)
      sfx.bad()
      setTimeout(() => setFeedback((f) => (f === 'bad' ? null : f)), 450)
    }
  }

  if (!round) {
    return (
      <div className="mq-menu">
        <button className="mq-start" onClick={() => start(null)}>
          <span className="mq-start-emoji">🚀</span>
          <span>מוכנים למבדק!</span>
          <small>10 שאלות מכל הנושאים</small>
        </button>
        <div className="library-header">או תרגלו נושא אחד:</div>
        <div className="mq-topics">
          {TOPICS.map((t, i) => (
            <button key={t.id} className={`mq-topic t${i % 6}`} onClick={() => start(t.kinds)}>
              <span className="mq-topic-emoji">{t.emoji}</span>
              {t.title}
            </button>
          ))}
        </div>
      </div>
    )
  }

  const total = round.qs.length
  if (idx >= total) {
    const great = stars >= total * 0.8
    return (
      <div className="modal-overlay">
        <div className="modal-card">
          <img src="/mascot.png" alt="" style={{ width: 90, mixBlendMode: 'multiply' }} />
          <div className="modal-emoji">{great ? '🏆' : '🎉'}</div>
          <div className="modal-title">{great ? 'אלופים! מוכנים למבדק!' : 'כל הכבוד על התרגול!'}</div>
          <div className="modal-score">⭐ {stars} מתוך {total}</div>
          <button className="modal-play" onClick={() => start(round.kinds)}>▶ שחק שוב</button>
          <button className="mq-link" onClick={() => setRound(null)}>בחירת נושא</button>
        </div>
      </div>
    )
  }

  const q = round.qs[idx]
  const locked = feedback === 'ok'
  const props = { locked, onAnswer }

  return (
    <>
      <div className="mq-top">
        <button className="mq-exit" onClick={() => { speechSynthesis.cancel(); setRound(null) }} aria-label="חזרה לנושאים">✖</button>
        <div className="trace-progress mq-progress"><div style={{ width: `${(idx / total) * 100}%` }} /></div>
        <span className="mq-stars">⭐ {stars}</span>
      </div>
      <div className="status mq-prompt">
        <span>{q.prompt}</span>
        <button className="mq-speak" onClick={() => speak(q.prompt)} aria-label="הקראה">🔊</button>
      </div>
      <div key={idx} onClick={() => oops && feedback !== 'bad' && setOops('')} className={`mq-body ${feedback === 'bad' ? 'shake' : ''}`}>
        {q.mode === 'choice' && <Choice q={q} {...props} />}
        {q.mode === 'build' && <Build q={q} {...props} />}
        {q.mode === 'sequence' && <Sequence q={q} {...props} />}
        {q.mode === 'order' && <Order q={q} {...props} />}
        {q.mode === 'multi' && <Multi q={q} {...props} />}
      </div>
      <div className={`mq-oops ${oops && feedback !== 'ok' ? 'show' : ''}`}>{oops}</div>
      {feedback === 'ok' && <div className="mq-praise">🎉 {praise}</div>}
    </>
  )
}
