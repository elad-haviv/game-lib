// דפי הקריאה באזור ההורים: צילום, בדיקה ותיקון, האזנה ואישור
import { useCallback, useEffect, useRef, useState } from 'react'
import { PICS, clipsOf, type PageContent, type Pic, type Question, type ReadingPage } from '../../shared/page'
import { ApiError, api } from '../lib/api'
import { play, stopPlaying } from '../lib/record'
import { clipUrl } from '../games/reading/Reading'
import { Confirm } from './Parents'

type Saved = ReadingPage & { voices: { ready: number; total: number } }
type List = { pages: Saved[]; id?: number }
const EMPTY: PageContent = { title: '', sounds: [], words: [], story: [], questions: [] }
const go = (h: string) => { location.hash = `/parents/pages${h}` }
// הטיוטה נשארת גם אם אזור ההורים ננעל באמצע
let draft: { id?: number; page: PageContent } | null = null

/** מקטין לפני השליחה, ותוך כדי כך מסיר את פרטי הצילום כמו מיקום */
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('blob'))), 'image/jpeg', 0.88))
  } finally { URL.revokeObjectURL(url) }
}

export default function Pages({ at, who, onLocked }: { at: string; who: string; onLocked: () => void }) {
  const [list, setList] = useState<Saved[] | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState('')
  const run = useCallback(async (f: () => Promise<List | void>, wait = '') => {
    setMsg(''); setBusy(wait || 'רגע...')
    try { const r = await f(); if (r) setList(r.pages); return true } catch (e) {
      const s = e instanceof ApiError ? e.status : 0
      if (s === 403) onLocked()
      else setMsg(s === 429 ? 'היו היום יותר מדי צילומים. אפשר להקליד את הדף, או לנסות מחר.' : s === 502 ? 'לא הצלחתי לקרוא את הצילום. כדאי לצלם שוב מקרוב ובאור טוב, או להקליד.' : s === 400 ? 'חסר תוכן: צריך שם לדף, ולפחות שני צלילים, ארבע מילים או משפט אחד.' : 'זה לא הצליח. נסו שוב.')
      return false
    } finally { setBusy('') }
  }, [onLocked])
  useEffect(() => { void run(() => api<List>('/parent/pages')) }, [run])
  useEffect(() => stopPlaying, [at])

  const scan = (file: File) => void run(async () => {
    const r = await fetch('/api/parent/pages/scan', { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: await shrink(file), signal: AbortSignal.timeout(90_000) })
    const j = await r.json().catch(() => ({})) as { page?: PageContent; error?: string }
    if (!r.ok || !j.page) throw new ApiError(r.status, j.error ?? '')
    draft = { page: j.page }
    go('/new')
  }, 'קורא את הצילום. זה לוקח עד דקה.')

  const state = <>{msg && <p className="error" role="alert">{msg}</p>}{busy && <p role="status">{busy}</p>}</>
  if (!list) return <><Head title="דפי קריאה" back={() => { location.hash = '/parents' }} />{state}</>

  const [id, step] = [Number(at) || 0, at]
  const page = list.find((p) => p.id === id)
  if (step === 'new' || step.startsWith('edit')) {
    const old = list.find((p) => p.id === Number(step.slice(4)))
    const init = draft && draft.id === old?.id ? draft.page : old ?? EMPTY
    return <Edit key={step} init={init} scanned={!old && !!draft} busy={!!busy} state={state} keep={(p) => { draft = { id: old?.id, page: p } }}
      back={() => { draft = null; go(old ? `/${old.id}` : '') }}
      save={(p) => void run(async () => {
        const r = await api<List>(old ? `/parent/pages/${old.id}` : '/parent/pages', old ? 'PUT' : 'POST', p)
        draft = null
        go(`/${old?.id ?? r.id}`)
        return r
      }, 'שומר...')} />
  }
  if (page) return <Listen page={page} who={who} state={state} run={run} />
  return (
    <>
      <Head title="דפי קריאה" back={() => { location.hash = '/parents' }} />
      {state}
      <label className={`btn dark file ${busy ? 'wait' : ''}`}>צילום דף חדש<input type="file" accept="image/*" disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) scan(f) }} /></label>
      <p className="fine">כדאי לצלם רק את הצלילים, המילים והסיפור, בלי שמות. הצילום נשלח דרך OpenRouter ל-Google כדי לקרוא את הטקסט, ולא נשמר בשרת. שום דבר לא מוצג לילדים לפני שאישרתם.</p>
      <button className="btn plain" disabled={!!busy} onClick={() => { draft = null; go('/new') }}>הקלדה בלי צילום</button>
      <h2>הדפים</h2>
      {!list.length && <p>עוד אין דפים.</p>}
      {list.map((p) => <div className="line-item" key={p.id}><span>{p.title}<small>{p.live ? 'מוצג במשחק' : 'טיוטה, לא מוצג'} · נוסף ב-{p.created.split('-').reverse().join('.')}</small></span><button className="small" onClick={() => go(`/${p.id}`)}>פתיחה</button></div>)}
    </>
  )
}

const Head = ({ title, back }: { title: string; back: () => void }) => <div className="head"><h1>{title}</h1><button className="small" onClick={back}>חזרה</button></div>

const split = (s: string) => s.split(/[\s,]+/).filter(Boolean)
function Edit({ init, scanned, busy, state, keep, back, save }: { init: PageContent; scanned: boolean; busy: boolean; state: React.ReactNode; keep: (p: PageContent) => void; back: () => void; save: (p: PageContent) => void }) {
  const [title, setTitle] = useState(init.title)
  const [sounds, setSounds] = useState(init.sounds.join(' '))
  const [words, setWords] = useState(init.words.map((w) => w.t).join(' '))
  const [pics, setPics] = useState<Record<string, Pic | undefined>>(() => Object.fromEntries(init.words.map((w) => [w.t, w.pic])))
  const [story, setStory] = useState(init.story.join('\n'))
  const [qs, setQs] = useState<Question[]>(init.questions)
  const lines = story.split('\n').map((s) => s.trim()).filter(Boolean)
  const page: PageContent = { title, sounds: split(sounds), words: [...new Set(split(words))].map((t) => ({ t, ...(pics[t] ? { pic: pics[t] } : {}) })), story: lines, questions: qs }
  const latest = useRef(keep)
  latest.current = keep
  const json = JSON.stringify(page)
  useEffect(() => latest.current(JSON.parse(json)), [json])
  const setQ = (i: number, x: Partial<Question>) => setQs(qs.map((q, k) => (k === i ? { ...q, ...x } : q)))
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); save(page) }}>
      <Head title={scanned ? 'בדיקת הדף' : 'עריכת דף'} back={back} />
      {scanned && <p className="sum">כך נקרא הדף מהצילום. כדאי להשוות לדף המודפס, ובעיקר את הניקוד: לפיו הקול מקריא.</p>}
      <label>שם הדף<input value={title} maxLength={60} required onChange={(e) => setTitle(e.target.value)} /></label>
      <label>הצלילים החדשים<input value={sounds} onChange={(e) => setSounds(e.target.value)} /><small>רווח בין צליל לצליל.</small></label>
      <label>המילים<textarea rows={4} value={words} onChange={(e) => setWords(e.target.value)} /><small>רווח בין מילה למילה.</small></label>
      {page.words.length > 0 && <details><summary>ציורים למילים ({page.words.filter((w) => w.pic).length})</summary>
        {page.words.map((w) => <div className="line-item" key={w.t}><b>{w.t}</b><select aria-label={`ציור למילה ${w.t}`} value={w.pic ?? ''} onChange={(e) => setPics({ ...pics, [w.t]: (e.target.value || undefined) as Pic | undefined })}><option value="">בלי ציור</option>{Object.entries(PICS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>)}
      </details>}
      <label>הסיפור<textarea rows={8} value={story} onChange={(e) => setStory(e.target.value)} /><small>כל משפט בשורה חדשה.</small></label>
      {lines.length > 0 && <>
        <h2>שאלות על הסיפור</h2>
        <p>את השאלות כתב המחשב, הן לא מהדף. התשובה הראשונה היא הנכונה, ובמשחק הסדר מתערבב.</p>
        {qs.map((q, i) => (
          <fieldset className="panel" key={i}>
            <label>שאלה<input value={q.q} maxLength={80} onChange={(e) => setQ(i, { q: e.target.value })} /></label>
            {[0, 1, 2].map((k) => <label key={k}>{k ? 'תשובה לא נכונה' : 'התשובה הנכונה'}<input value={q.opts[k]?.t ?? ''} maxLength={24} onChange={(e) => setQ(i, { opts: [0, 1, 2].map((n) => (n === k ? { t: e.target.value } : q.opts[n] ?? { t: '' })) })} /></label>)}
            <label>מתי לשאול<select value={Math.min(q.after, lines.length - 1)} onChange={(e) => setQ(i, { after: Number(e.target.value) })}>{lines.map((_, n) => <option key={n} value={n}>אחרי משפט {n + 1}</option>)}</select></label>
            <button type="button" className="small" onClick={() => setQs(qs.filter((_, k) => k !== i))}>להסיר את השאלה</button>
          </fieldset>
        ))}
        {qs.length < 6 && <button type="button" className="btn plain" onClick={() => setQs([...qs, { after: lines.length - 1, q: '', opts: [] }])}>הוספת שאלה</button>}
      </>}
      {state}
      <button className="btn dark" disabled={busy}>שמירה והמשך להאזנה</button>
    </form>
  )
}

function Listen({ page, who, state, run }: { page: Saved; who: string; state: React.ReactNode; run: (f: () => Promise<List | void>, wait?: string) => Promise<boolean> }) {
  const [on, setOn] = useState(-1)
  const [bad, setBad] = useState(-1)
  const clips = clipsOf(page), { ready, total } = page.voices
  // הקולות מוקלטים ברקע אחרי השמירה. בודקים מדי פעם כמה כבר מוכנים.
  const tries = useRef(0)
  useEffect(() => {
    if (ready >= total || tries.current > 20) return
    const t = setTimeout(() => { tries.current++; api<List>('/parent/pages').then((r) => run(async () => r), () => {}) }, 6000)
    return () => clearTimeout(t)
  }, [page, ready, total, run])
  const hear = async (n: number) => {
    stopPlaying(); setOn(n); setBad(-1)
    try {
      await play((async () => { const r = await fetch(`${clipUrl(page, n)}&who=${who}`, { signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error('speech'); return r.blob() })())
    } catch { setBad(n) }
    setOn((x) => (x === n ? -1 : x))
  }
  const show = (live: boolean) => void run(() => api<List>(`/parent/pages/${page.id}/show`, 'POST', { live }))
  return (
    <>
      <Head title={page.title} back={() => go('')} />
      <p className="sum">{page.live ? 'הדף מוצג במשחק.' : 'הדף עוד לא מוצג לילדים.'} {ready < total ? `הקולות מוקלטים: ${ready} מתוך ${total}.` : 'כל הקולות מוכנים.'}</p>
      {state}
      {page.live ? <button className="btn plain" onClick={() => show(false)}>להסתיר מהמשחק</button> : <button className="btn dark" onClick={() => show(true)}>לאשר ולהציג במשחק</button>}
      <button className="btn plain" onClick={() => go(`/edit${page.id}`)}>עריכת הדף</button>
      <h2>האזנה</h2>
      <p>אם משהו נשמע לא נכון, קודם בודקים את הניקוד, ואם הוא נכון מקליטים שוב.</p>
      {clips.map((t, n) => (
        <div className="line-item" key={t}><span>{t}{bad === n && <small className="error">הקול עוד לא מוכן. נסו שוב בעוד רגע.</small>}</span>
          <span className="confirm"><button className="small" disabled={on === n} aria-label={`לשמוע: ${t}`} onClick={() => void hear(n)}>{on === n ? '...' : 'לשמוע'}</button>
            <button className="small" aria-label={`להקליט שוב: ${t}`} onClick={() => void run(() => api<List>(`/parent/pages/${page.id}/voice`, 'POST', { n }), 'ההקלטה הישנה נמחקה. לחצו על "לשמוע" כדי להקליט חדשה.')}>להקליט שוב</button></span></div>
      ))}
      <section className="panel"><div className="line-item"><span>מחיקת הדף</span><Confirm label="מחיקה" ask="למחוק לתמיד?" onYes={() => void run(async () => { const r = await api<List>(`/parent/pages/${page.id}`, 'DELETE'); go(''); return r })} /></div></section>
    </>
  )
}
