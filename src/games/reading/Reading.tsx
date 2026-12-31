// דף הקריאה השבועי: צלילים, מילים וסיפור. התוכן מגיע מהשרת, והמשחק לא מקשיב לקריאה.
import { useEffect, useRef, useState } from 'react'
import { PICS, clipsOf, readKey, spoken, stationTasks, stationsOf, tokens, type Actor, type Kind, type Pic, type ReadAnswer, type ReadingPage, type Station, type Task } from '../../../shared/page'
import { clipText } from '../../../shared/phrases'
import { api, type Child } from '../../lib/api'
import { sfx } from '../../lib/audio'
import { PRAISE, addClips, preload, type Line } from '../../lib/voice'
import Dots from '../../ui/Dots'
import { Talker, usePlay } from '../../ui/kit'

export const picUrl = (p: Pic) => `/art/${p}.webp`
const STATION: Record<Station, { name: string; art: string; bg: string; deep: string }> = {
  sounds: { name: 'צְלִילִים', art: '/art/notes.webp', bg: '#FFD978', deep: '#B07C12' },
  words: { name: 'מִלִּים', art: '/art/chalk.webp', bg: '#BEE3A8', deep: '#5E8F3F' },
  story: { name: 'סִפּוּר', art: '/art/elephant.webp', bg: '#F7B3CB', deep: '#A92F62' },
}
const clipId = (p: ReadingPage, t: string) => `page${p.id}.${clipsOf(p).indexOf(t)}`
export const clipUrl = (p: ReadingPage, n: number) => `/api/read/${p.id}/${n}?v=${p.v}`

// תשובות מאז הטעינה האחרונה מהשרת, כדי שגם סיבוב נוסף ימשיך מאותו מקום
let base: ReadAnswer[] | undefined
let extra: ReadAnswer[] = []
function history(c: Child) {
  if (base !== c.reading) { base = c.reading; extra = [] }
  return [...(c.reading ?? []), ...extra]
}
const note = (page: number, kind: Kind, what: string, ok: boolean) => void extra.push({ page, kind, what, ok, day: new Date().toLocaleDateString('en-CA') })

let lastPage = 0 // הדף שנבחר נשאר גם בסיבוב הבא
export default function Reading() {
  const { child, tell } = usePlay()
  const [pages, setPages] = useState<ReadingPage[] | null>(null)
  const [bad, setBad] = useState(false)
  const [pick, setPick] = useState(lastPage)
  const [station, setStation] = useState<Station | null>(null)
  const load = () => {
    setBad(false)
    api<{ pages: ReadingPage[] }>('/read').then(({ pages: l }) => {
      for (const p of l) addClips(clipsOf(p).map((text, n) => ({ id: `page${p.id}.${n}`, url: clipUrl(p, n), text })))
      setPages(l)
    }, () => setBad(true))
  }
  useEffect(() => { load(); preload(['rhi', 'rsnd', 'rword', 'rpic', 'rread', 'rdone', 'again', ...PRAISE], child); void tell(['rhi']) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (!pages) return bad
    ? <div className="read-empty"><h1>אֵין חִבּוּר לָאִינְטֶרְנֶט</h1><button className="btn main" onClick={load}>לְנַסּוֹת שׁוּב</button></div>
    : <Talker child={child} line={['rhi']} onTap={() => void tell(['rhi'])} />
  const page = pages.find((p) => p.id === pick) ?? pages[0]
  if (!page) return <div className="read-empty"><img src="/art/page.webp" alt="" /><h1>עוֹד אֵין דַּף קְרִיאָה</h1><p>הורים: מוסיפים דף באזור ההורים.</p></div>
  if (station) return <Round page={page} station={station} />
  const past = history(child)
  return (
    <>
      <Talker child={child} line={['rhi']} onTap={() => void tell(['rhi'])} />
      <h1 className="read-title">{page.title}</h1>
      <div className="stations">
        {stationsOf(page).map((s) => {
          const { name, art, bg, deep } = STATION[s], done = past.some((a) => a.page === page.id && a.kind === 'end' && a.what === s)
          return <button key={s} style={{ background: bg, boxShadow: `0 6px 0 ${deep}` }} onClick={() => { sfx.tap(); setStation(s) }}><img src={art} alt="" /><span>{name}</span>{done && <img src="/art/star.webp" alt="סיימת" className="got" />}</button>
        })}
      </div>
      {pages.length > 1 && <div className="read-pages">{pages.map((p) => <button key={p.id} aria-pressed={p === page} onClick={() => { lastPage = p.id; setPick(p.id) }}>{p.title}</button>)}</div>}
    </>
  )
}

const fresh = { miss: [] as string[], ok: false }
function Round({ page, station }: { page: ReadingPage; station: Station }) {
  const { child, tell, event, finish } = usePlay()
  const [tasks] = useState<Task[]>(() => stationTasks(page, station, history(child)))
  const [i, setI] = useState(0)
  const [{ miss, ok }, setS] = useState(fresh)
  const [line, setLine] = useState<Line>([])
  const [lit, setLit] = useState('')
  const helped = useRef(new Set<string>())
  const ended = useRef(false)
  const t = tasks[i]
  const id = (s: string) => clipId(page, s)
  const ask = (x: Task): Line => (x.k === 'hear' ? [x.kind === 's' ? 'rsnd' : 'rword', id(x.t)] : x.k === 'pic' ? ['rpic'] : x.k === 'story' ? ['rread'] : [id(x.q)])
  /** מה כתוב בבועה: את המילה שצריך למצוא לא כותבים שם */
  const bubble = line.map((x) => clipText(String(x), child.gender) ?? '').join(' ').trim() || (t.k === 'q' ? t.q : clipText('rread', child.gender)!)
  const say = (l: Line) => { setLine(l); void tell(l) }

  useEffect(() => {
    preload(tasks.flatMap((x) => (x.k === 'story' ? [page.story[x.n], ...tokens(page.story[x.n]).map(spoken)] : [x.k === 'q' ? x.q : x.t])).slice(0, 24).map(id), child)
    say(ask(t))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function log(kind: Kind, what: string, right: boolean, n = 0) {
    note(page.id, kind, what, right)
    event({ type: 'answer', game: 'reading', key: readKey(page.id, kind, what), ok: right, n })
  }
  const right = t.k === 'hear' ? t.t : t.k === 'story' ? '' : t.right
  function pick(o: string) {
    if (ok || miss.includes(o) || t.k === 'story') return
    if (o !== right) { sfx.bad(); setS({ miss: [...miss, o], ok }); return say(['again', ...(t.k === 'hear' ? [id(t.t)] : [])]) }
    sfx.ok()
    setS({ miss, ok: true })
    log(t.k === 'hear' ? t.kind : t.k === 'pic' ? 'w' : 'q', t.k === 'q' ? String(t.n) : t.t, !miss.length, miss.length)
    say([PRAISE[i % PRAISE.length], ...(t.k === 'q' ? [] : [id(t.t)])])
  }
  function tapWord(w: string, k: number) {
    if (t.k !== 'story') return
    if (!ok && !helped.current.has(`${t.n}.${k}`)) { helped.current.add(`${t.n}.${k}`); log('h', w, false) }
    const me = `${i}.${k}`
    setLit(me)
    void tell([id(w)]).then(() => setLit((x) => (x === me ? '' : x)))
  }
  function read() {
    if (t.k !== 'story' || ok) return
    sfx.ok()
    setS({ miss, ok: true })
    void tell([id(page.story[t.n])])
  }
  function next() {
    if (i + 1 < tasks.length) {
      const n = tasks[i + 1]
      setI(i + 1); setS(fresh); setLit('')
      // ההוראה של הסיפור נאמרת רק בפעם הראשונה, כדי שיהיה שקט לקרוא
      if (n.k === 'story') { setLine(['rread']); void tell([]) } else say(ask(n))
      return
    }
    if (ended.current) return
    ended.current = true
    note(page.id, 'end', station, true)
    finish(['rdone'], readKey(page.id, 'end', station))
  }

  const cls = (o: string) => `${ok && o === right ? 'yes' : miss.length > 1 && o === right ? 'tip' : ''} ${miss.includes(o) ? 'no' : ''}`
  return (
    <>
      <Dots total={tasks.length} done={i + (ok ? 1 : 0)} />
      <Talker child={child} line={line} text={bubble} onTap={() => void tell(ok ? line : ask(t))} />
      {t.k === 'story' ? <>
        <Scene page={page} read={t.n + (ok ? 1 : 0)} />
        <div className={tokens(page.story[t.n]).length > 5 ? 'read-words many' : 'read-words'}>
          {tokens(page.story[t.n]).map((w, k) => <button key={`${i}.${k}`} className={lit === `${i}.${k}` ? 'lit' : ''} aria-label={`לשמוע: ${w}`} onClick={() => tapWord(spoken(w), k)}>{w}</button>)}
        </div>
      </> : (
        <div className="read-task">
          {t.k === 'hear'
            ? <button className="hear" aria-label="לשמוע שוב" onClick={() => void tell([id(t.t)])}><img src="/art/sound.webp" alt="" /></button>
            : <div className={t.k === 'q' ? 'read-card q' : 'read-card'}>{t.k === 'q' ? t.q : t.t}</div>}
          {t.k === 'hear'
            ? <div className={t.kind === 's' ? 'read-opts sounds' : 'read-opts'}>{t.opts.map((o) => <button key={o} className={cls(o)} disabled={ok || miss.includes(o)} onClick={() => pick(o)}>{o}</button>)}</div>
            : <div className="read-opts pics">{(t.k === 'pic' ? t.opts.map((p) => ({ t: p as string, pic: p as Pic | undefined })) : t.opts.every((o) => o.pic) ? t.opts : t.opts.map((o) => ({ t: o.t, pic: undefined }))).map((o) => (
                <button key={o.t} className={cls(o.t)} disabled={ok || miss.includes(o.t)} aria-label={o.pic ? PICS[o.pic] : o.t} onClick={() => pick(o.t)}>{o.pic ? <img src={picUrl(o.pic)} alt="" /> : o.t}</button>
              ))}</div>}
        </div>
      )}
      <div className="read-dock">
        {ok ? <button className="onward" onClick={next}>הָלְאָה<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12H4M10 6l-6 6 6 6" /></svg></button>
          : t.k === 'story' && <button className="onward i-read" onClick={read}>קָרָאתִי<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 13l4.5 4.5L19 7" /></svg></button>}
      </div>
    </>
  )
}

const GROW: Pic[] = ['butterfly', 'balloon', 'duck', 'star', 'strawberry']
/** הציור של הסיפור. בדף בלי ציור משלו, האחו מתמלא במשהו חדש אחרי כל משפט. */
function Scene({ page, read }: { page: ReadingPage; read: number }) {
  const shown = page.scene ?? page.story.map((_, k): Actor => ({ pic: GROW[k % GROW.length], bottom: 5 + ((k * 17) % 34), h: 30, x: page.story.concat('').map((_, n) => (n > k ? 4 + ((k * 37) % 80) : null)) }))
  return (
    <div className="scene" role="img" aria-label="הציור של הסיפור">
      <img src="/art/bg.webp" alt="" className="scene-bg" />
      {shown.map((a, k) => {
        const x = a.x[read] ?? a.x.slice(0, read).filter((n) => n !== null).at(-1) ?? a.x.find((n) => n !== null) ?? 0
        return <img key={k} src={picUrl(a.pic)} alt="" className="mv" style={{ right: `${x}%`, bottom: `${a.bottom}%`, height: `${a.h}%`, opacity: a.x[read] === null ? 0 : 1 }} />
      })}
    </div>
  )
}
