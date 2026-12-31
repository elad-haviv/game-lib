import { createContext, useCallback, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import type { Child, GameEvent } from '../lib/api'
import type { Animal } from '../../shared/levels'
import { hush, isMuted, lineText, say, setMuted, type Line } from '../lib/voice'
import Mascot from './Mascot'

export const THEME: Record<Animal, { main: string; deep: string; pale: string }> = {
  lady: { main: '#F27BA5', deep: '#A92F62', pale: '#FFE3EC' },
  cow: { main: '#B79CEB', deep: '#6743A8', pale: '#ECE4FA' },
  ele: { main: '#8CCB7A', deep: '#3E7A35', pale: '#E3F3DB' },
  duck: { main: '#FFD25E', deep: '#86590A', pale: '#FFF1C9' },
}
export const themeVars = (a: Animal) => ({ '--main': THEME[a].main, '--deep': THEME[a].deep, '--pale': THEME[a].pale }) as CSSProperties

/** לשון פנייה לפי הילד: f או m */
export const forChild = (c: Child, f: string, m: string) => (c.gender === 'm' ? m : f)

export interface Play {
  child: Child
  line: Line
  tell: (l: Line) => Promise<void>
  event: (e: Omit<GameEvent, 'child'>) => void
  /** סוף סיבוב: מדבקה, מסך סיום, ואם נגמר הזמן נפרדים */
  finish: (line?: Line, key?: string) => void
}
export const PlayCtx = createContext<Play>(null!)
export const usePlay = () => useContext(PlayCtx)

export function useVoice(child: Child, first: Line) {
  const [line, setLine] = useState<Line>(first)
  const tell = useCallback((l: Line) => { setLine(l); return say(l, child) }, [child.id, child.animal, child.gender]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => hush, [])
  return { line, tell }
}

export function MuteButton() {
  const [m, set] = useState(isMuted())
  return (
    <button className={`round-btn ${m ? 'off' : ''}`} aria-label={m ? 'להפעיל קול' : 'להשתיק'} aria-pressed={m} onClick={() => { setMuted(!m); set(!m) }}>
      <img src="/art/sound.webp" alt="" />
    </button>
  )
}

/** הדמות עם הבועה. נגיעה חוזרת על המשפט. */
export function Talker({ child, line, text = lineText(line, child.gender), big, onTap, wave }: { child: Child; line: Line; text?: string; big?: boolean; onTap: () => void; wave?: number }) {
  return (
    <button className={big ? 'talker big' : 'talker'} onClick={onTap} aria-label={'לשמוע שוב: ' + text}>
      <span className="talker-pic"><Mascot who={child.animal} talks wave={wave} /></span>
      <span className="bubble">{text}</span>
    </button>
  )
}

export function Sheet({ children }: { children: ReactNode }) {
  return <div className="veil"><div className="sheet" role="dialog" aria-modal="true">{children}</div></div>
}
