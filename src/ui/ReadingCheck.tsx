import { useCallback, useEffect, useRef, useState } from 'react'
import { SENTENCES, heardWords, wordsOf, type ReadingState } from '../../shared/reading'
import { ApiError, api } from '../lib/api'
import { play, record, stopPlaying } from '../lib/record'
import { Confirm } from './Parents'

const MAX_SEC = 40

/** בדיקה זמנית: הילדה קוראת 10 משפטים, ההורה מסמן מה נקרא נכון, ומשווים למה שהמחשב שמע */
export default function ReadingCheck({ onLocked }: { onLocked: () => void }) {
  const [st, setSt] = useState<ReadingState | null>(null)
  const [at, setAt] = useState(0)
  const [msg, setMsg] = useState('')
  const [phase, setPhase] = useState<'idle' | 'rec' | 'busy'>('idle')
  const [clip, setClip] = useState<Blob | null>(null)
  const [wrong, setWrong] = useState<number[]>([])
  const [result, setResult] = useState(false)
  const rec = useRef<Awaited<ReturnType<typeof record>> | null>(null)
  const alive = useRef(true)

  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 403) onLocked()
    else setMsg('אין חיבור לשרת. נסו שוב.')
  }, [onLocked])
  useEffect(() => {
    alive.current = true
    api<ReadingState>('/parent/reading').then((s) => {
      setSt(s)
      const next = s.items.findIndex((x) => !x?.wrong || x.heard === null)
      if (next >= 0) setAt(next); else setResult(true)
    }, fail)
    return () => { alive.current = false; rec.current?.cancel(); stopPlaying() }
  }, [fail])
  useEffect(() => { setClip(null); setMsg(''); setWrong(st?.items[at]?.wrong ?? []); stopPlaying() }, [at]) // eslint-disable-line react-hooks/exhaustive-deps

  const stop = useCallback(async () => {
    const r = rec.current
    if (!r) return
    rec.current = null
    setPhase('busy')
    try { setClip(await r.stop()) } catch { setMsg('ההקלטה לא הצליחה. נסו שוב.') }
    setPhase('idle')
  }, [])
  useEffect(() => {
    if (phase !== 'rec') return
    const t = setTimeout(() => void stop(), MAX_SEC * 1000)
    return () => clearTimeout(t)
  }, [phase, stop])

  if (!st) return <p role="status">{msg || 'טוען...'}</p>
  const back = () => { location.hash = '/parents' }
  const head = <div className="head"><h1>בדיקת הקשבה</h1><button className="small" onClick={back} disabled={phase !== 'idle'}>חזרה</button></div>
  const t = st.totals
  const numbers = <>
    <p className="sum">{t.right ? <>מתוך {t.right} מילים שנקראו נכון, המחשב הבין <b>{t.rightHeard}</b> ({Math.round((t.rightHeard / t.right) * 100)}%).</> : 'עוד אין משפטים מסומנים.'}
      {t.wrong > 0 && <><br />מילים שנקראו לא נכון: {t.wrong}. המחשב שם לב ל-<b>{t.wrongCaught}</b> מהן.</>}</p>
    <p className="fine">לפי {t.sentences} משפטים מתוך {SENTENCES.length}. כדי לבנות משחק שמקשיב רצוי להגיע ל-90% לפחות במילים שנקראו נכון. טעות בניקוד בלבד המחשב לא רואה.</p>
  </>
  if (st.closed) return <>{head}<h2>הבדיקה הסתיימה</h2><p>ההקלטות נמחקו מהשרת. נשארו רק המספרים.</p>{numbers}</>

  const item = st.items[at], words = wordsOf(SENTENCES[at])
  const start = async () => {
    setMsg(''); setClip(null); stopPlaying(); setPhase('busy')
    try {
      const r = await record()
      if (!alive.current) return r.cancel()
      rec.current = r
      setPhase('rec')
    } catch { setMsg('אין גישה למיקרופון. צריך לאשר אותו לאתר הזה בהגדרות הדפדפן.'); setPhase('idle') }
  }
  const send = async (wav: Blob | null) => {
    setPhase('busy'); setMsg('')
    try {
      const r = await fetch(`/api/parent/reading/${at}`, { method: 'POST', signal: AbortSignal.timeout(60_000), headers: { 'content-type': wav ? 'audio/wav' : 'application/json' }, body: wav ?? '{}' })
      if (r.ok) setSt(await r.json() as ReadingState)
      else if (r.status === 409) setSt(await api<ReadingState>('/parent/reading')) // כבר נשלחה
      else throw new ApiError(r.status, '')
      setClip(null)
    } catch (e) { fail(e) }
    setPhase('idle')
  }
  const saveMarks = async () => {
    setPhase('busy'); setMsg('')
    try {
      const s = await api<ReadingState>(`/parent/reading/${at}`, 'PUT', { wrong })
      setSt(s)
      const next = s.items.findIndex((x) => !x?.wrong || x.heard === null)
      if (next >= 0) setAt(next); else setResult(true)
    } catch (e) { fail(e) }
    setPhase('idle')
  }
  const end = async () => { try { stopPlaying(); setSt(await api<ReadingState>('/parent/reading', 'DELETE')) } catch (e) { fail(e) } }
  const saved = () => play(fetch(`/api/parent/reading/${at}`).then((r) => { if (!r.ok) throw new ApiError(r.status, ''); return r.blob() })).catch(fail)
  const del = <section className="panel"><h2>סיום ומחיקה</h2><div className="line-item"><span>מוחק את כל ההקלטות ומסיים את הבדיקה<small>המספרים המסכמים נשארים. בלי מחיקה, הכול נמחק לבד אחרי שבוע.</small></span><Confirm label="מחיקה" ask="לסיים?" onYes={() => void end()} /></div></section>

  if (result) return (
    <>{head}{msg && <p className="error" role="alert">{msg}</p>}<h2>התוצאה</h2>{numbers}
      <h2>מה המחשב שמע</h2>
      {st.items.map((x, i) => x && x.heard !== null && <div className="line-item" key={i}><span>{SENTENCES[i]}<small>{x.heard || 'לא שמע כלום'}</small></span><button className="small" onClick={() => { setAt(i); setResult(false) }}>פתיחה</button></div>)}
      {st.items.some((x) => !x?.wrong || x.heard === null) && <button className="btn dark" onClick={() => setResult(false)}>להמשיך בבדיקה</button>}
      {del}
    </>
  )
  return (
    <>
      {head}
      {!st.items.some(Boolean) && <p>הילדה קוראת כל משפט בקול, ואחר כך מסמנים מה נקרא נכון. לכל משפט אפשר לשלוח הקלטה אחת. היא נשלחת לזיהוי דיבור בלי שם וגיל, אז לא כדאי להגיד שמות בזמן ההקלטה.</p>}
      <p className="fine">משפט {at + 1} מתוך {SENTENCES.length}</p>
      {msg && <p className="error" role="alert">{msg}</p>}
      <div className="read-line">{item && item.heard !== null
        ? words.map((w, i) => <button key={i} aria-pressed={wrong.includes(i)} className={wrong.includes(i) ? 'bad' : ''} onClick={() => setWrong(wrong.includes(i) ? wrong.filter((x) => x !== i) : [...wrong, i])}>{w}</button>)
        : SENTENCES[at]}</div>
      {!item && phase === 'rec' && <button className="btn main rec" onClick={() => void stop()}>סיימנו לקרוא</button>}
      {!item && phase !== 'rec' && !clip && <button className="btn main" disabled={phase === 'busy'} onClick={() => void start()}>להקליט</button>}
      {!item && phase !== 'rec' && clip && <>
        <button className="btn plain" onClick={() => void play(clip).catch(() => setMsg('הניגון לא הצליח.'))}>להשמיע</button>
        <button className="btn plain" disabled={phase === 'busy'} onClick={() => void start()}>להקליט מחדש</button>
        <button className="btn dark" disabled={phase === 'busy'} onClick={() => void send(clip)}>{phase === 'busy' ? 'שולח...' : 'לשלוח לזיהוי'}</button>
      </>}
      {item && item.heard === null && <><p>ההקלטה נשמרה, אבל הזיהוי לא הצליח.</p><button className="btn dark" disabled={phase === 'busy'} onClick={() => void send(null)}>{phase === 'busy' ? 'שולח...' : 'לנסות שוב'}</button></>}
      {item && item.heard !== null && <>
        <p>נגעו במילים שנקראו לא נכון. אם הכול נכון, פשוט ממשיכים.</p>
        <button className="btn plain" onClick={() => void saved()}>להשמיע</button>
        <button className="btn dark" disabled={phase === 'busy'} onClick={() => void saveMarks()}>{wrong.length ? 'לשמור ולהמשיך' : 'הכול נכון, להמשיך'}</button>
        {item.wrong && <p className="sum">המחשב שמע: {item.heard || 'כלום'}<br />{heardWords(SENTENCES[at], item.heard).every(Boolean) ? 'הבין את כל המילים.' : `לא הבין: ${words.filter((_, i) => !heardWords(SENTENCES[at], item.heard!)[i]).join(', ')}`}</p>}
      </>}
      {st.items.some((x) => x?.wrong) && <button className="btn plain" disabled={phase !== 'idle'} onClick={() => setResult(true)}>לראות תוצאה</button>}
      {st.items.some(Boolean) && del}
    </>
  )
}
