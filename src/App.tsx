import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ApiError, api, flush, track, type Child, type FamilyState } from './lib/api'
import { sfx } from './lib/audio'
import { PRAISE, hush, preload, type Line } from './lib/voice'
import { ANIMALS, plays } from '../shared/levels'
import { GAMES, gamesFor } from './games'
import Mascot from './ui/Mascot'
import { MuteButton, PlayCtx, Sheet, Talker, forChild, themeVars, useVoice, type Play } from './ui/kit'
import Parents from './ui/Parents'

const go = (h: string) => { location.hash = h }
function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  const [r, set] = useState(read)
  useEffect(() => {
    const f = () => set(read())
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  return r
}

export default function App() {
  const route = useRoute()
  const [fam, setFam] = useState<FamilyState | null>(null)
  const [err, setErr] = useState<'pair' | 'net' | null>(null)
  const reload = useCallback(async () => {
    await flush()
    try {
      setFam(await api<FamilyState>('/state'))
      setErr(null)
    } catch (e) { setErr(e instanceof ApiError && e.status === 401 ? 'pair' : 'net') }
  }, [])
  // טעינה מחדש בכל חזרה למסך הבחירה ולבית של הילד, כדי שהרמות והזמן יהיו עדכניים
  const inGame = !!route[2]
  const place = inGame ? 'game' : route.join('/')
  useEffect(() => { if (!inGame || !fam) void reload() }, [place, inGame, reload]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible' && !location.hash.split('/')[3]) void reload() }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [reload])

  let body
  if (err === 'pair') body = <Pair onDone={reload} />
  else if (!fam) body = err ? <Offline retry={reload} /> : <div className="page center"><div className="load-pic"><Mascot who="lady" /></div></div>
  else if (route[0] === 'parents') body = <Parents pinSet={fam.pinSet} child={Number(route[1]) || 0} check={route[1] === 'reading'} pages={route[1] === 'pages' ? route[2] ?? 'list' : ''} onChange={reload} />
  else {
    const c = route[0] === 'k' ? fam.children.find((x) => x.id === Number(route[1])) : undefined
    body = c ? <Kid key={c.id} child={c} where={route[2]} setChild={(n) => setFam((s) => s && { ...s, children: s.children.map((x) => (x.id === n.id ? n : x)) })} /> : <Who fam={fam} />
  }
  return <div className="app"><img src="/art/bg.webp" alt="" className={inGame ? 'bg dim' : 'bg'} />{body}</div>
}

function Offline({ retry }: { retry: () => void }) {
  return (
    <div className="page center">
      <div className="load-pic"><Mascot who="cow" /></div>
      <h1>אֵין חִבּוּר לָאִינְטֶרְנֶט</h1>
      <button className="btn main" onClick={retry}>לְנַסּוֹת שׁוּב</button>
    </div>
  )
}

/** טלפון חדש: סיסמה משפחתית פעם אחת. עד אז לא מוצג שום פרט על הילדים. */
function Pair({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('')
  const [label, setLabel] = useState('')
  const [msg, setMsg] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await api('/pair', 'POST', { password: pw, label: label.trim() || 'טלפון' })
      onDone()
    } catch (x) {
      const s = x instanceof ApiError ? x.status : 0
      setMsg(s === 403 ? 'הסיסמה לא נכונה.' : s === 429 ? 'היו יותר מדי ניסיונות. אפשר לנסות שוב בעוד רבע שעה.' : s === 503 ? 'עוד לא הוגדרה סיסמה משפחתית בשרת.' : 'אין חיבור. נסו שוב.')
    }
  }
  return (
    <div className="page pair">
      <div className="pair-pics">{ANIMALS.map((a) => <span key={a}><Mascot who={a} /></span>)}</div>
      <form className="card form" onSubmit={submit}>
        <h1>חיבור הטלפון</h1>
        <p>ההורים מקלידים את הסיסמה המשפחתית פעם אחת בכל טלפון.</p>
        <label>סיסמה משפחתית<input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
        <label>שם לטלפון הזה<input value={label} maxLength={40} placeholder="למשל: הטאבלט בסלון" onChange={(e) => setLabel(e.target.value)} /></label>
        {msg && <p className="error" role="alert">{msg}</p>}
        <button className="btn dark">חיבור</button>
      </form>
    </div>
  )
}

function Who({ fam }: { fam: FamilyState }) {
  return (
    <div className="page who">
      <h1>{fam.children.length ? 'מִי מְשַׂחֵק הַיּוֹם?' : 'ברוכים הבאים!'}</h1>
      {fam.children.length === 0 && <p className="card note">כדי להתחיל, נכנסים לאזור ההורים, בוחרים קוד ומוסיפים את הילדים.</p>}
      <div className="kids">
        {fam.children.map((c) => (
          <button key={c.id} className="kid" style={themeVars(c.animal)} onClick={() => { sfx.tap(); go(`/k/${c.id}`) }}>
            <span className="kid-pic"><Mascot who={c.animal} /></span>
            <span className="kid-name">{c.nikud}</span>
          </button>
        ))}
      </div>
      <button className="pill parents-link" onClick={() => go('/parents')}><img src="/art/lock.webp" alt="" />להורים</button>
    </div>
  )
}

const timeUp = (c: Child) => c.limitMin > 0 && c.todaySec >= c.limitMin * 60

function Kid({ child, where, setChild }: { child: Child; where?: string; setChild: (c: Child) => void }) {
  if (!plays(child.stage)) return <Little child={child} />
  const game = gamesFor(child.stage).find((g) => g.id === where)
  if (where === 'garden') return <Garden child={child} />
  if (game) return <Game key={game.id} child={child} game={game} setChild={setChild} />
  return timeUp(child) ? <Bye child={child} /> : <Home child={child} />
}

function Home({ child }: { child: Child }) {
  const { line, tell } = useVoice(child, [child.animal === 'cow' ? 'hi_cow' : 'hi'])
  const [wave, setWave] = useState(0)
  const games = gamesFor(child.stage)
  const hello = () => { setWave((w) => w + 1); void tell(['name', child.animal === 'cow' ? 'hi_cow' : 'hi']) }
  useEffect(() => { hello(); preload([...PRAISE, 'again', 'hint', 'show', 'done', 'count', 'trace', 'who', 'turn'], child) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={games.length > 5 ? 'page home five six' : games.length > 4 ? 'page home five' : 'page home'} style={themeVars(child.animal)}>
      <div className="tint" />
      <div className="top">
        <button className="pill name" onClick={() => go('/')} aria-label="להחליף ילד">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5" /></svg>
          {child.nikud}
        </button>
        <span className="top-side">
          <button className="pill stars" onClick={() => go(`/k/${child.id}/garden`)} aria-label={`המדבקות שלי: ${child.stickers}`}><img src="/art/star.webp" alt="" />{child.stickers}</button>
          <MuteButton />
        </span>
      </div>
      <Talker big child={child} line={line} onTap={hello} wave={wave} />
      <div className="games">
        {games.map((g) => (
          <button key={g.id} className="game-btn" style={{ background: g.bg, boxShadow: `0 6px 0 ${g.deep}` }} onClick={() => { sfx.tap(); go(`/k/${child.id}/${g.id}`) }}>
            <img src={g.art} alt="" /><span>{g.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function Bye({ child }: { child: Child }) {
  const { line, tell } = useVoice(child, ['bye'])
  useEffect(() => { void tell(['bye']) }, [tell])
  return (
    <div className="page home bye" style={themeVars(child.animal)}>
      <div className="tint" />
      <Talker big child={child} line={line} onTap={() => void tell(['bye'])} wave={1} />
      <button className="btn main" onClick={() => go(`/k/${child.id}/garden`)}><img src="/art/star.webp" alt="" />הַמַּדְבֵּקוֹת שֶׁלִּי</button>
      <button className="btn plain" onClick={() => go('/')}><img src="/art/home.webp" alt="" />לַהַתְחָלָה</button>
    </div>
  )
}

/** לקטנים שעוד לא משחקים: פרופיל ודמות. המשחקים שלהם יגיעו בשלב הבא. */
function Little({ child }: { child: Child }) {
  const [wave, setWave] = useState(1)
  return (
    <div className="page little" style={themeVars(child.animal)}>
      <div className="tint" />
      <div className="top"><button className="round-btn" onClick={() => go('/')} aria-label="חזרה"><img src="/art/home.webp" alt="" /></button></div>
      <button className="little-pic" onClick={() => { sfx.ok(); setWave(wave + 1) }} aria-label="הדמות" key={wave % 2} ><Mascot who={child.animal} /></button>
      <h1>{child.nikud}</h1>
      <p className="card">{child.stage === 'baby'
        ? 'כאן יהיו להורים שירים ורעיונות להצצה וקוקו, בלי משחק מסך.'
        : 'בשלב הבא: נוגעים בדמות ושומעים מילה, יחד עם אמא או אבא.'}</p>
    </div>
  )
}

const STICKERS = ['flower', 'butterfly', 'star', 'balloon', 'strawberry', 'fish', 'pear', 'apple', 'grapes']
export const stickerAt = (i: number) => STICKERS[i % STICKERS.length]
function Garden({ child }: { child: Child }) {
  const { line, tell } = useVoice(child, ['garden'])
  useEffect(() => { void tell(['garden']) }, [tell])
  const from = Math.max(0, child.stickers - 60)
  return (
    <div className="page garden" style={themeVars(child.animal)}>
      <div className="tint" />
      <div className="top"><button className="round-btn" onClick={() => go(`/k/${child.id}`)} aria-label="חזרה"><img src="/art/home.webp" alt="" /></button><span className="pill stars"><img src="/art/star.webp" alt="" />{child.stickers}</span><MuteButton /></div>
      <Talker child={child} line={line} onTap={() => void tell(['garden'])} />
      <div className="stickers">
        {Array.from({ length: child.stickers - from }, (_, k) => {
          const i = from + k
          return <img key={i} src={`/art/${stickerAt(i)}.webp`} alt="" style={{ transform: `rotate(${((i * 47) % 30) - 15}deg) translateY(${(i * 31) % 14}px)` }} />
        })}
      </div>
    </div>
  )
}

/** מסגרת משותפת לכל המשחקים: דיבור, מדידת זמן, יציאה, מדבקה וסיום */
function Game({ child, game, setChild }: { child: Child; game: (typeof GAMES)[number]; setChild: (c: Child) => void }) {
  const { line, tell } = useVoice(child, [game.id === 'letters' || game.id === 'english' ? 'trace' : game.id === 'ttt' ? 'who' : game.id === 'sums' ? 'picnic' : game.id === 'reading' ? 'rhi' : 'count'])
  const [round, setRound] = useState(0)
  const [done, setDone] = useState<Line | null>(null)
  const [exit, setExit] = useState(false)
  const now = useRef(child)
  now.current = child
  const lastTouch = useRef(Date.now())
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const home = () => { hush(); go(`/k/${child.id}`) }

  // סופרים רק זמן שבו המסך פתוח ונוגעים בו
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState !== 'visible' || Date.now() - lastTouch.current > 60_000) return
      track({ child: child.id, type: 'time', game: game.id, n: 10 })
      setChild({ ...now.current, todaySec: now.current.todaySec + 10 })
    }, 10_000)
    return () => clearInterval(t)
  }, [child.id, game.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const play = useMemo<Play>(() => ({
    child, line, tell,
    event: (e) => track({ ...e, child: child.id }),
    finish: (l = ['done'], key) => {
      if (!alive.current) return
      track({ child: child.id, type: 'round', game: game.id, key })
      setChild({ ...now.current, stickers: now.current.stickers + 1 })
      sfx.win()
      setDone(l)
      void tell(l)
    },
  }), [child, line, tell, game.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const El = game.el
  return (
    <div className="page game" style={themeVars(child.animal)} onPointerDown={() => { lastTouch.current = Date.now() }}>
      <div className="tint" />
      <PlayCtx value={play}>
        <div className="top">
          <button className="round-btn" onClick={() => { hush(); setExit(true) }} aria-label="יציאה מהמשחק"><img src="/art/home.webp" alt="" /></button>
          <div id="dots" />
          <MuteButton />
        </div>
        <El key={round} />
      </PlayCtx>
      {done && (
        <Sheet>
          <div className="sheet-pic"><Mascot who={child.animal} talks wave={1} /></div>
          <h2>{done[0] === 'done' ? 'סִיַּמְנוּ!' : done[0] === 'done2' ? 'הַפִּיקְנִיק מוּכָן!' : done[0] === 'rdone' ? 'קָרָאת נִפְלָא!' : done[0] === 'won' ? 'שָׁלוֹשׁ בְּשׁוּרָה!' : done[0] === 'draw' ? 'תֵּיקוּ!' : 'שִׂחַקְנוּ יָפֶה!'}</h2>
          {done[0] === 'done2' && <img src="/art/picnic.webp" alt="" className="picnic" />}
          <div className="sticker"><img src={`/art/${stickerAt(child.stickers - 1)}.webp`} alt="" />מַדְבֵּקָה חֲדָשָׁה!</div>
          {timeUp(child)
            ? <button className="btn main" onClick={home}>לְהִתְרָאוֹת</button>
            : <>
                <button className="btn main" onClick={() => { hush(); setDone(null); setRound(round + 1) }}>{done[0] === 'done2' ? 'עוֹד פִּיקְנִיק' : 'עוֹד פַּעַם'}</button>
                <button className="btn plain" onClick={home}>מִשְׂחָק אַחֵר</button>
              </>}
        </Sheet>
      )}
      {exit && !done && (
        <Sheet>
          <h2>לְהַמְשִׁיךְ לְשַׂחֵק?</h2>
          <button className="btn main" onClick={() => setExit(false)}>{forChild(child, 'כֵּן, מַמְשִׁיכָה!', 'כֵּן, מַמְשִׁיךְ!')}</button>
          <button className="btn plain" onClick={home}><img src="/art/home.webp" alt="" />הַבַּיְתָה</button>
        </Sheet>
      )}
    </div>
  )
}
