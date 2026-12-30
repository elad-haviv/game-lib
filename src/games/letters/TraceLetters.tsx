import { useEffect, useMemo, useRef, useState } from 'react'
import { LETTERS, BRUSH_COLORS, type Letter } from './data'
import { ENGLISH } from './english'
import { Talker, usePlay } from '../../ui/kit'
import Dots from '../../ui/Dots'
import { sfx } from '../../lib/audio'
import { letterClip } from '../../../shared/phrases'

type Pt = [number, number]
const TOL = 16 // סטייה מותרת מהמסלול (יחידות SVG)
const START_TOL = 20 // רדיוס התחלה מהעיגול הירוק, גם אחרי הרמת אצבע
const PER_ROUND = 3
const COLOR_NAMES = ['אדום', 'ורוד', 'כחול', 'תכלת', 'ירוק', 'צהוב']
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])

// דגימת נתיב SVG לנקודות צפופות בעזרת getPointAtLength
function samplePath(d: string, step = 1.5): Pt[] {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  el.setAttribute('d', d)
  const len = el.getTotalLength()
  const n = Math.max(2, Math.ceil(len / step))
  return Array.from({ length: n + 1 }, (_, i) => { const p = el.getPointAtLength((len * i) / n); return [p.x, p.y] })
}

const BASE: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' }
/** בגן מתחילים מהאותיות של השם. בכיתה א' לפי סדר האלף-בית. */
function orderFor(name: string, kinder: boolean): number[] {
  const all = LETTERS.map((_, i) => i)
  if (!kinder) return all
  const mine = [...new Set([...name].map((c) => LETTERS.findIndex((l) => l.char === (BASE[c] ?? c))).filter((i) => i >= 0))]
  return [...mine, ...all.filter((i) => !mine.includes(i))]
}

/** אותו משחק לשתי השפות. order: סדר ההצגה, לפי מקום במערך letters */
function Trace({ letters, order, game, ltr }: { letters: Letter[]; order: number[]; game: 'letters' | 'english'; ltr?: boolean }) {
  const { child, line, tell, event, finish } = usePlay()
  const [at, setAt] = useState<number | null>(null)
  const [stroke, setStroke] = useState(0)
  const [prog, setProg] = useState(0) // 0..1 בקו הנוכחי. לא נמחק גם כשהאצבע סוטה.
  const [color, setColor] = useState(BRUSH_COLORS[child.animal === 'cow' ? 2 : 1])
  const [demo, setDemo] = useState(false)
  const [written, setWritten] = useState(0)
  const [ready, setReady] = useState(false) // האות הושלמה
  const [wroteNow, setWroteNow] = useState<string[]>([])
  const helped = useRef(false)
  const svg = useRef<SVGSVGElement>(null)
  const down = useRef(false)

  const letter = at === null ? null : letters[at]
  const cur = letter?.strokes[Math.min(stroke, letter.strokes.length - 1)]
  const pts = useMemo(() => (cur ? samplePath(cur) : []), [cur])

  useEffect(() => { void tell(['trace']) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function open(i: number) {
    setAt(i); setStroke(0); setProg(0); setDemo(false); setReady(false)
    helped.current = false
    void tell([letterClip(letters[i].char)])
  }
  function toPt(e: React.PointerEvent): Pt {
    const m = svg.current!.getScreenCTM()!.inverse()
    return [e.clientX * m.a + e.clientY * m.c + m.e, e.clientX * m.b + e.clientY * m.d + m.f]
  }
  const idx = Math.round(prog * (pts.length - 1))

  function onDown(e: React.PointerEvent) {
    if (demo || ready || !letter) return
    if (dist(toPt(e), pts[idx]) > START_TOL) return
    down.current = true
    try { svg.current!.setPointerCapture(e.pointerId) } catch { /* */ }
  }
  function onMove(e: React.PointerEvent) {
    if (!down.current || !letter) return
    const p = toPt(e)
    // מחפשים רק קצת קדימה, כדי שאי אפשר יהיה לדלג על חלק מהקו
    let best = Infinity, bi = idx
    for (let i = idx; i < Math.min(pts.length, idx + 14); i++) {
      const d = dist(p, pts[i])
      if (d < best) { best = d; bi = i }
    }
    if (best > TOL || bi <= idx) return
    if (bi < pts.length - 3) return setProg(bi / (pts.length - 1))
    down.current = false
    setProg(0)
    setStroke(stroke + 1)
    sfx.tap()
    if (stroke + 1 >= letter.strokes.length) complete()
  }
  function complete() {
    setReady(true)
    sfx.ok()
    event({ type: 'letter', game, key: letter!.char, ok: !helped.current })
    setWroteNow((w) => [...w, letter!.char])
    const n = written + 1
    setWritten(n)
    // גם בלי קול נותנים רגע להסתכל על האות לפני מסך הסיום
    void Promise.all([tell(['wrote', letterClip(letter!.char)]), new Promise((r) => setTimeout(r, 1600))]).then(() => { if (n >= PER_ROUND) finish() })
  }

  // הדגמה: הדמות כותבת את האות קו אחר קו, ואז מתחילים מחדש
  useEffect(() => {
    if (!demo || !letter) return
    let s = 0, p = 0
    setStroke(0); setProg(0)
    const t = setInterval(() => {
      p += 0.035
      if (p >= 1) { p = 0; s++ }
      if (s >= letter.strokes.length) {
        clearInterval(t)
        setStroke(s)
        setTimeout(() => { setStroke(0); setProg(0); setDemo(false); void tell(['trace']) }, 900)
        return
      }
      setStroke(s); setProg(p)
    }, 40)
    return () => clearInterval(t)
  }, [demo]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!letter) {
    return (
      <>
        <Dots total={PER_ROUND} done={written} />
        <Talker child={child} line={line} onTap={() => void tell(line)} />
        <div className="letters-grid" dir={ltr ? 'ltr' : undefined}>
          {order.map((i) => {
            const c = letters[i].char, lv = wroteNow.includes(c) ? 2 : child.letters[c] ?? 0
            return <button key={c} className={`letter-btn lv${lv}`} onClick={() => open(i)}>{c}{lv === 2 && <img src="/art/star.webp" alt="" />}</button>
          })}
        </div>
      </>
    )
  }
  const tracing = stroke < letter.strokes.length
  const here = pts[idx], ahead = pts[Math.min(pts.length - 1, idx + 6)], end = pts[pts.length - 1]
  const ang = (Math.atan2(ahead[1] - here[1], ahead[0] - here[0]) * 180) / Math.PI
  const next = order[(order.indexOf(at!) + 1) % order.length]
  return (
    <>
      <Dots total={PER_ROUND} done={written} />
      <Talker child={child} line={line} onTap={() => void tell(line)} />
      <div className="trace-card">
        <svg ref={svg} viewBox="-3 7 106 100" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { down.current = false }} onPointerCancel={() => { down.current = false }} role="img" aria-label={`האות ${letter.name}`}>
          {letter.strokes.map((d, i) => <path key={i} d={d} className="ghost" />)}
          {letter.strokes.map((d, i) => {
            const p = i < stroke ? 100 : i === stroke ? prog * 100 : 0
            return p > 0 && <path key={i} d={d} className="ink" stroke={color} pathLength={100} strokeDasharray={`${p} 300`} />
          })}
          {tracing && <>
            <path d={cur} className="guide" />
            <circle cx={end[0]} cy={end[1]} r="5" fill="#FFFDF7" stroke="#6743A8" strokeWidth="2.4" />
            <g transform={`translate(${here[0]} ${here[1]}) rotate(${ang})`}><circle r="8.5" fill="#2F7D4F" stroke="#FFFDF7" strokeWidth="2" /><path d="M-3.4 0H3.4M.4-3 3.4 0 .4 3" className="arrow" /></g>
          </>}
        </svg>
      </div>
      <div className="inks">
        {BRUSH_COLORS.map((c, i) => <button key={c} className={c === color ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={COLOR_NAMES[i]} aria-pressed={c === color} />)}
      </div>
      <div className="row">
        <button className="btn plain" onClick={() => { setAt(null); void tell(['trace']) }}>אוֹתִיּוֹת</button>
        {ready
          ? <button className="btn main" onClick={() => { if (written < PER_ROUND) open(next) }}>הָאוֹת הַבָּאָה</button>
          : <button className="btn main" disabled={demo} onClick={() => { helped.current = true; setDemo(true); void tell(['watch']) }}>לִרְאוֹת אֵיךְ</button>}
      </div>
    </>
  )
}

export default function TraceLetters() {
  const { child } = usePlay()
  const order = useMemo(() => orderFor(child.name, child.stage === 'kinder'), [child.name, child.stage])
  return <Trace letters={LETTERS} order={order} game="letters" />
}

const A_TO_Z = ENGLISH.map((_, i) => i)
export const TraceEnglish = () => <Trace letters={ENGLISH} order={A_TO_Z} game="english" ltr />
