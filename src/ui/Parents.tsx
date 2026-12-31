import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ANIMALS, LADDER, SKILL_NAMES, STAGES, plays, type Animal, type Level, type Skill, type Stage } from '../../shared/levels'
import type { Gender } from '../../shared/phrases'
import { LETTERS } from '../games/letters/data'
import { ENGLISH } from '../games/letters/english'
import { gamesFor } from '../games'
import { ApiError, api, type ChildReport, type Overview } from '../lib/api'
import SumsReport from './SumsReport'
import ReadingCheck from './ReadingCheck'
import ReadingReport from './ReadingReport'
import Pages from './Pages'
import Mascot, { ANIMAL_NAMES } from './Mascot'
import { themeVars } from './kit'

const STAGE_NAMES: Record<Stage, string> = { grade1: "כיתה א'", kinder: 'גן', toddler: 'גיל שנתיים', baby: 'תינוק או תינוקת' }
const LEVEL_NAMES = ['עוד אין מספיק מידע', 'בתרגול', 'נוח']
const IDEAS: Partial<Record<Skill, string>> = {
  count5: 'בזמן עריכת השולחן, לבקש 4 כפיות ולספור אותן יחד בקול.',
  match5: 'לכתוב מספר על פתק, ולהניח לידו אותה כמות של אבני משחק.',
  build5: 'לבקש "תביאי לי 3 גרביים" בזמן קיפול הכביסה, ולספור יחד.',
  count: 'לספור מדרגות בקול בדרך הביתה, עד 10 ובחזרה.',
  match: 'לשחק בקלפים: מי מוצא ראשון את המספר שמתאים לכמות.',
  build: 'לשים בקערה בדיוק 8 ענבים, ולבדוק יחד בספירה.',
  to10: 'לשים 10 אגוזים בקערה, להסתיר כמה ביד, ולשאול כמה חסר.',
  vase: 'לחלק 7 צעצועים לשתי קופסאות, ולשאול כמה יש בכל אחת.',
  before: 'לספור לאחור מ-10 לפני שיוצאים מהבית, כמו חללית.',
  after: 'להגיד מספר, ומי שמולך אומר את הבא אחריו.',
  order: 'לסדר ארבעה קלפים מהקטן לגדול.',
}
const minutes = (n: number) => (n === 1 ? 'דקה אחת' : `${n} דקות`)
const errText = (e: unknown) => (e instanceof ApiError && e.status === 403 ? 'אזור ההורים נסגר. צריך להקליד את הקוד שוב.' : 'השמירה לא הצליחה. נסו שוב.')

export default function Parents({ pinSet, child, check, pages, onChange }: { pinSet: boolean; child: number; check: boolean; pages: string; onChange: () => Promise<void> }) {
  const [data, setData] = useState<Overview | null>(null)
  const [locked, setLocked] = useState(false)
  const [msg, setMsg] = useState('')
  const load = useCallback(async () => {
    try { setData(await api<Overview>('/parent/overview')); setLocked(false) } catch (e) {
      if (e instanceof ApiError && e.status === 403) { setData(null); setLocked(true) } else setMsg('אין חיבור לשרת. נסו שוב.')
    }
  }, [])
  useEffect(() => { void load() }, [load])
  const lock = useCallback(() => setLocked(true), [])
  const run = async (f: () => Promise<unknown>) => {
    setMsg('')
    try { await f(); await load(); void onChange() } catch (e) { setMsg(errText(e)); if (e instanceof ApiError && e.status === 403) setLocked(true) }
  }
  const leave = async () => { await api('/parent/close', 'POST').catch(() => {}); await onChange(); location.hash = '/' }

  if (locked) return <Gate pinSet={pinSet} onOpen={async () => { await onChange(); await load() }} />
  if (!data) return <div className="page parents"><p role="status">{msg || 'טוען...'}</p></div>
  const c = data.children.find((x) => x.id === child)
  return (
    <div className="page parents" key={check ? 'reading' : pages ? 'pages' : child}>
      {msg && <p className="error" role="alert">{msg}</p>}
      {check ? <ReadingCheck onLocked={lock} /> : pages ? <Pages at={pages} who={data.children.find((x) => x.stage === 'grade1')?.animal ?? 'lady'} onLocked={lock} /> : c ? <Report c={c} run={run} /> : <Main data={data} run={run} leave={leave} />}
    </div>
  )
}

type Run = (f: () => Promise<unknown>) => Promise<void>

function Gate({ pinSet, onOpen }: { pinSet: boolean; onOpen: () => Promise<void> }) {
  const [pin, setPin] = useState('')
  const [first, setFirst] = useState('') // בקביעת קוד מקלידים פעמיים
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  async function full(p: string) {
    if (!pinSet && !first) { setFirst(p); setPin(''); return }
    if (!pinSet && first !== p) { setFirst(''); setPin(''); setMsg('הקודים לא זהים. נתחיל שוב.'); return }
    setBusy(true)
    try {
      await api(pinSet ? '/parent/login' : '/parent/pin', 'POST', { pin: p })
      await onOpen()
    } catch (e) {
      setMsg(e instanceof ApiError && e.status === 429 ? 'היו 5 ניסיונות שגויים. אפשר לנסות שוב בעוד רבע שעה.' : e instanceof ApiError && e.status === 403 ? 'הקוד לא נכון.' : 'אין חיבור. נסו שוב.')
      setPin('')
    }
    setBusy(false)
  }
  const tap = (k: string) => {
    if (busy) return
    if (k === '⌫') return setPin(pin.slice(0, -1))
    if (pin.length >= 6) return
    setMsg('')
    setPin(pin + k)
    if (pin.length === 5) void full(pin + k)
  }
  return (
    <div className="page gate">
      <div className="top"><button className="round-btn" onClick={() => { location.hash = '/' }} aria-label="חזרה"><img src="/art/home.webp" alt="" /></button></div>
      <img src="/art/lock.webp" alt="" className="lock" />
      <h1>{pinSet ? 'כניסת הורים' : first ? 'ושוב, כדי לוודא' : 'בחרו קוד להורים'}</h1>
      <p className={msg ? 'error' : ''} role={msg ? 'alert' : undefined}>{msg || 'שש ספרות'}</p>
      <div className="pins" dir="ltr" aria-label={`${pin.length} מתוך 6 ספרות`}>{Array.from({ length: 6 }, (_, i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}</div>
      <div className="keys" dir="ltr">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) => (k ? <button key={i} onClick={() => tap(k)} aria-label={k === '⌫' ? 'מחיקה' : k}>{k}</button> : <span key={i} />))}</div>
    </div>
  )
}

function LimitChips({ value, onPick }: { value: number | null; onPick: (n: number) => void }) {
  return <div className="chips">{[0, 10, 15, 20, 30, 45].map((n) => <button key={n} aria-pressed={value === n} onClick={() => onPick(n)}>{n || 'בלי'}</button>)}</div>
}

function summary(c: ChildReport) {
  if (!plays(c.stage)) return 'עוד בלי משחקים. הפרופיל מוכן.'
  const total = c.days.reduce((a, d) => a + d.min, 0), days = c.days.filter((d) => d.min > 0).length
  if (!total && !c.stickers) return 'עוד לא היו משחקים.'
  const time = total ? `${minutes(total)} בשבעת הימים האחרונים, ב-${days === 1 ? 'יום אחד' : `${days} ימים`}` : 'פחות מדקה בשבעת הימים האחרונים'
  return `${time}. ${c.stickers === 1 ? 'מדבקה אחת' : `${c.stickers} מדבקות`}.`
}

function Main({ data, run, leave }: { data: Overview; run: Run; leave: () => void }) {
  const [adding, setAdding] = useState(data.children.length === 0)
  const lims = new Set(data.children.map((c) => c.limitMin))
  return (
    <>
      <div className="head"><h1>השבוע של הילדים</h1><button className="small" onClick={leave}>יציאה</button></div>
      <div className="pkids">
        {data.children.map((c) => (
          <button key={c.id} style={themeVars(c.animal)} onClick={() => { location.hash = `/parents/${c.id}` }}>
            <span className="pkid-pic"><Mascot who={c.animal} /></span>
            <span><b>{c.name}</b>{summary(c)}{plays(c.stage) && <strong>{c.limitMin ? `היום: ${Math.floor(c.todaySec / 60)} מתוך ${minutes(c.limitMin)}` : `היום: ${minutes(Math.floor(c.todaySec / 60))}, בלי הגבלה`}</strong>}</span>
          </button>
        ))}
      </div>
      {adding
        ? <ChildForm onCancel={data.children.length ? () => setAdding(false) : undefined} onSave={async (v) => { await run(() => api('/parent/child', 'POST', v)); setAdding(false) }} />
        : <button className="btn plain" onClick={() => setAdding(true)}>הוספת ילד או ילדה</button>}
      {data.children.length > 0 && (
        <section className="panel">
          <h2>הגבלת זמן ליום, לכולם</h2>
          <p>בדקות. בעמוד של כל ילד אפשר לקבוע אחרת.</p>
          <LimitChips value={lims.size === 1 ? [...lims][0] : null} onPick={(n) => void run(() => api('/parent/limit', 'POST', { limitMin: n }))} />
        </section>
      )}
      <section className="panel">
        <h2>דפי קריאה</h2>
        <p>מצלמים את הדף השבועי, בודקים את הניקוד, והוא הופך למשחק של כיתה א'.</p>
        <button className="btn plain" onClick={() => { location.hash = '/parents/pages' }}>הוספה ועריכה</button>
      </section>
      <section className="panel">
        <h2>בדיקת הקשבה לקריאה</h2>
        <p>עשרה משפטים קצרים, כדי לבדוק אם האפליקציה מבינה קריאה בקול.</p>
        <button className="btn plain" onClick={() => { location.hash = '/parents/reading' }}>לבדיקה</button>
      </section>
      <section className="panel">
        <h2>מכשירים מחוברים</h2>
        {data.devices.map((d) => (
          <div className="line-item" key={d.id}><span>{d.label}{d.me && ' (המכשיר הזה)'}<small>שימוש אחרון: {d.seen.split('-').reverse().join('.')}</small></span>{!d.me && <Confirm label="ניתוק" ask="לנתק?" onYes={() => void run(() => api(`/parent/device/${d.id}`, 'DELETE'))} />}</div>
        ))}
      </section>
      <ChangePin run={run} />
    </>
  )
}

function ChangePin({ run }: { run: Run }) {
  const [open, setOpen] = useState(false)
  const [pin, setPin] = useState('')
  if (!open) return <button className="btn plain" onClick={() => setOpen(true)}>החלפת קוד ההורים</button>
  return (
    <form className="panel form" onSubmit={(e) => { e.preventDefault(); void run(() => api('/parent/pin', 'POST', { pin })).then(() => { setOpen(false); setPin('') }) }}>
      <label>קוד חדש, שש ספרות<input inputMode="numeric" pattern="\d{6}" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} required dir="ltr" /></label>
      <button className="btn dark">שמירה</button>
    </form>
  )
}

/** כפתור שמבקש אישור נוסף לפני פעולה שאי אפשר לבטל */
export function Confirm({ label, ask, onYes }: { label: string; ask: string; onYes: () => void }) {
  const [sure, setSure] = useState(false)
  return sure
    ? <span className="confirm">{ask}<button className="small danger" onClick={() => { setSure(false); onYes() }}>כן</button><button className="small" onClick={() => setSure(false)}>לא</button></span>
    : <button className="small" onClick={() => setSure(true)}>{label}</button>
}

interface Fields { name: string; nikud: string; animal: Animal; stage: Stage; gender: Gender }
function ChildForm({ init, onSave, onCancel }: { init?: Fields; onSave: (v: Fields) => Promise<void>; onCancel?: () => void }) {
  const [v, setV] = useState<Fields>(init ?? { name: '', nikud: '', animal: 'lady', stage: 'kinder', gender: 'f' })
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); await onSave({ ...v, name: v.name.trim(), nikud: v.nikud.trim() }); setBusy(false) }
  return (
    <form className="panel form" onSubmit={submit}>
      <h2>{init ? 'עריכת הפרופיל' : 'ילד או ילדה חדשים'}</h2>
      <label>שם<input value={v.name} maxLength={30} required onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
      <label>השם עם ניקוד, לא חובה<input value={v.nikud} maxLength={60} onChange={(e) => setV({ ...v, nikud: e.target.value })} /><small>כך הדמות תדע איך להגיד אותו.</small></label>
      <fieldset><legend>דמות</legend><div className="animals">{ANIMALS.map((a) => <button type="button" key={a} aria-pressed={v.animal === a} aria-label={ANIMAL_NAMES[a]} style={themeVars(a)} onClick={() => setV({ ...v, animal: a })}><Mascot who={a} /></button>)}</div></fieldset>
      <fieldset><legend>שלב</legend><div className="chips wrap">{STAGES.map((s) => <button type="button" key={s} aria-pressed={v.stage === s} onClick={() => setV({ ...v, stage: s })}>{STAGE_NAMES[s]}</button>)}</div></fieldset>
      <fieldset><legend>איך הדמות פונה</legend><div className="chips"><button type="button" aria-pressed={v.gender === 'f'} onClick={() => setV({ ...v, gender: 'f' })}>בלשון נקבה</button><button type="button" aria-pressed={v.gender === 'm'} onClick={() => setV({ ...v, gender: 'm' })}>בלשון זכר</button></div></fieldset>
      <button className="btn dark" disabled={busy || !v.name.trim()}>שמירה</button>
      {onCancel && <button type="button" className="btn plain" onClick={onCancel}>ביטול</button>}
    </form>
  )
}

const Tag = ({ lv }: { lv: Level }) => <span className={`tag lv${lv}`}>{LEVEL_NAMES[lv]}</span>

function Report({ c, run }: { c: ChildReport; run: Run }) {
  const [edit, setEdit] = useState(false)
  const back = () => { location.hash = '/parents' }
  const max = Math.max(10, ...c.days.map((d) => d.min))
  const active = plays(c.stage)
  const ladder = active ? LADDER[c.stage as 'kinder'] : []
  const focus = ladder.find((s) => c.skills[s] === 1) ?? ladder.find((s) => (c.skills[s] ?? 0) < 2)
  return (
    <div style={themeVars(c.animal)}>
      <div className="head"><span className="pkid-pic"><Mascot who={c.animal} /></span><h1>{c.name}</h1><button className="small" onClick={back}>חזרה</button></div>
      <p className="sum">{summary(c)}</p>
      {active && <>
        <h2>דקות משחק בשבוע האחרון</h2>
        <div className="week">{c.days.map((d) => (
          <div key={d.day}><b>{d.min || ''}</b><i style={{ height: d.min ? Math.max(6, (d.min / max) * 84) : 3 }} className={d.min ? 'on' : ''} /><span>{'אבגדהוש'[new Date(d.day + 'T12:00:00Z').getUTCDay()]}</span></div>
        ))}</div>
        <h2>הגבלת זמן ליום</h2>
        <p>{c.limitMin ? `אחרי ${minutes(c.limitMin)} הדמות מסיימת את הסיבוב ונפרדת עד מחר. ` : 'בלי הגבלה, רק רואים כמה זמן היה משחק. '}היום: {minutes(Math.floor(c.todaySec / 60))}.</p>
        <LimitChips value={c.limitMin} onPick={(n) => void run(() => api(`/parent/child/${c.id}`, 'PUT', { limitMin: n }))} />
        <h2>משחקים</h2>
        {gamesFor(c.stage).map((g) => {
          const x = c.games.find((y) => y.game === g.id)
          return <div className="line-item" key={g.id}><span>{g.plain}</span><span>{x ? `${x.rounds === 1 ? 'סיבוב אחד' : `${x.rounds} סיבובים`}, לאחרונה ${new Date(x.last).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}` : 'עוד לא'}</span></div>
        })}
        {c.stage === 'grade1' && <><ReadingReport c={c} /><SumsReport c={c} /></>}
        <h2>אותיות בעברית</h2>
        <div className="lgrid">{LETTERS.map((l) => <span key={l.char} className={`lv${c.letters[l.char] ?? 0}`}>{l.char}</span>)}</div>
        <h2>אותיות באנגלית</h2>
        <div className="lgrid" dir="ltr">{ENGLISH.map((l) => <span key={l.char} className={`lv${c.letters[l.char] ?? 0}`}>{l.char}</span>)}</div>
        <div className="legend">{['עוד לא', 'עם עזרה או פעם אחת', 'לבד, לפחות פעמיים'].map((t, i) => <span key={t}><i className={`lv${i}`} />{t}</span>)}</div>
        <h2>מספרים</h2>
        {ladder.map((s) => <div className="line-item" key={s}><span>{SKILL_NAMES[s]}</span><Tag lv={c.skills[s] ?? 0} /></div>)}
        <p className="fine">״נוח״ אומר שלפחות 4 מתוך 5 תשובות היו נכונות בניסיון ראשון, בשני ימים שונים.</p>
        {focus && IDEAS[focus] && <><h2>רעיון למספרים בבית</h2><p className="sum">{IDEAS[focus]}</p></>}
      </>}
      {edit
        ? <ChildForm init={{ name: c.name, nikud: c.nikudRaw, animal: c.animal, stage: c.stage, gender: c.gender }} onCancel={() => setEdit(false)} onSave={async (v) => { await run(() => api(`/parent/child/${c.id}`, 'PUT', v)); setEdit(false) }} />
        : <button className="btn plain" onClick={() => setEdit(true)}>עריכת הפרופיל</button>}
      <section className="panel">
        <h2>מחיקה</h2>
        <div className="line-item"><span>ההתקדמות והמדבקות</span><Confirm label="מחיקה" ask="למחוק לתמיד?" onYes={() => void run(() => api(`/parent/child/${c.id}?scope=events`, 'DELETE'))} /></div>
        <div className="line-item"><span>כל הפרופיל</span><Confirm label="מחיקה" ask="למחוק לתמיד?" onYes={() => void run(() => api(`/parent/child/${c.id}?scope=child`, 'DELETE')).then(back)} /></div>
      </section>
    </div>
  )
}
