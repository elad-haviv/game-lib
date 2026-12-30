import { useEffect, useRef, useState } from 'react'
import { ANIMAL_NAMES } from '../../ui/Mascot'
import Mascot from '../../ui/Mascot'
import { Talker, usePlay } from '../../ui/kit'
import { sfx } from '../../lib/audio'
import type { Animal } from '../../../shared/levels'

type Cell = 'X' | 'O' | ''
type Mode = 'mascot' | 'friend'
const WIN_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]]
const winLine = (b: Cell[]) => WIN_LINES.find(([a, c, d]) => b[a] && b[a] === b[c] && b[a] === b[d])
const TURN: Record<Animal, string> = { lady: 'הַתּוֹר שֶׁל הַחִפּוּשִׁית', cow: 'הַתּוֹר שֶׁל הַפָּרָה', ele: 'הַתּוֹר שֶׁל הַפִּילוֹן', duck: 'הַתּוֹר שֶׁל הַבַּרְוָזוֹן' }

function Mark({ c }: { c: Cell }) {
  return (
    <svg viewBox="0 0 60 60" aria-hidden="true">
      {c === 'X' && <path d="M17 17 L43 43 M43 17 L17 43" stroke="#E2524C" strokeWidth="10" strokeLinecap="round" />}
      {c === 'O' && <circle cx="30" cy="30" r="15" fill="none" stroke="#3B78CC" strokeWidth="9" />}
    </svg>
  )
}

export default function TicTacToe() {
  const { child, line, tell, event, finish } = usePlay()
  const [mode, setMode] = useState<Mode | null>(null)
  const [board, setBoard] = useState<Cell[]>(Array(9).fill(''))
  const [turn, setTurn] = useState<'X' | 'O'>('X')
  const over = useRef(false)
  const win = winLine(board)

  useEffect(() => { if (!mode) void tell(['who']) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function put(i: number) {
    if (over.current || board[i]) return
    const b = [...board]
    b[i] = turn
    setBoard(b)
    sfx.tap()
    const w = winLine(b)
    if (w || b.every(Boolean)) {
      over.current = true
      const mine = turn === 'X'
      if (mode === 'mascot') event({ type: 'ttt', game: 'ttt', key: !w ? 'draw' : mine ? 'won' : 'lost', ok: !!w && mine })
      setTimeout(() => finish([!w ? 'draw' : mode === 'friend' || mine ? 'won' : 'lost']), 1000)
      return
    }
    setTurn(turn === 'X' ? 'O' : 'X')
  }

  // הדמות משחקת בנחת: אצל הקטנים בוחרת באקראי, אצל כיתה א' חוסמת לפעמים
  useEffect(() => {
    if (mode !== 'mascot' || over.current) return
    if (turn === 'X') { if (board.some(Boolean)) void tell(['turn']); return }
    const t = setTimeout(() => {
      const free = board.flatMap((c, i) => (c ? [] : [i]))
      const block = child.stage === 'grade1' && Math.random() < 0.6
        ? free.find((i) => winLine(board.map((c, j) => (j === i ? 'X' : c)))) : undefined
      put(block ?? free[Math.floor(Math.random() * free.length)])
    }, 1000)
    return () => clearTimeout(t)
  }, [turn, mode]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!mode) {
    return (
      <>
        <Talker child={child} line={line} onTap={() => void tell(line)} />
        <div className="ttt-modes">
          <button className="mode main" onClick={() => { setMode('mascot'); void tell(['turn']) }}><span className="mode-pic"><Mascot who={child.animal} /></span>{{ lady: 'עִם הַחִפּוּשִׁית', cow: 'עִם הַפָּרָה', ele: 'עִם הַפִּילוֹן', duck: 'עִם הַבַּרְוָזוֹן' }[child.animal]}</button>
          <button className="mode" onClick={() => { setMode('friend'); void tell(['turn']) }}><span className="mode-pic marks"><Mark c="X" /><Mark c="O" /></span>שְׁנֵי יְלָדִים</button>
        </div>
      </>
    )
  }
  return (
    <>
      <Talker child={child} line={line} onTap={() => void tell(line)} />
      <div className="ttt">
        <div className="ttt-board" dir="ltr">
          {board.map((c, i) => (
            <button key={i} className={win?.includes(i) ? 'win' : ''} aria-label={`משבצת ${i + 1}, ${c === 'X' ? 'איקס' : c === 'O' ? 'עיגול' : 'ריקה'}`} onClick={() => { if (mode === 'friend' || turn === 'X') put(i) }}><Mark c={c} /></button>
          ))}
        </div>
        <div className="ttt-turns">
          <span className={turn === 'X' ? 'on' : ''}><Mark c="X" />{mode === 'friend' ? 'אִיקְס' : 'הַתּוֹר שֶׁלִּי'}</span>
          <span className={turn === 'O' ? 'on' : ''} title={ANIMAL_NAMES[child.animal]}><Mark c="O" />{mode === 'friend' ? 'עִגּוּל' : TURN[child.animal]}</span>
        </div>
      </div>
    </>
  )
}
