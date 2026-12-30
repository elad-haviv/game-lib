import { useEffect, useRef } from 'react'
import rig from './rig.json'
import { level } from '../lib/voice'
import type { Animal } from '../../shared/levels'

interface Part { id: string; x: number; y: number; w: number; h: number; ox: number; oy: number; z: number }
const RIG = rig as unknown as Partial<Record<Animal, { parts: Part[]; neck: number[] }>>
export const ANIMAL_NAMES: Record<Animal, string> = { lady: 'חיפושית ורודה', cow: 'פרה סגולה', ele: 'פילון תות', duck: 'ברווזון צהוב' }

/** הדמות מחוברת מחלקים שזזים בנפרד. talks: הפה זז עם הדיבור. כל שינוי ב-wave מנופף ביד. */
export default function Mascot({ who, talks = false, wave = 0 }: { who: Animal; talks?: boolean; wave?: number }) {
  const root = useRef<HTMLDivElement>(null)
  const waveAt = useRef(-9999)
  const r = RIG[who]

  useEffect(() => { if (wave) waveAt.current = performance.now() }, [wave])

  useEffect(() => {
    const el = root.current
    if (!el) return
    const parts = Object.fromEntries([...el.querySelectorAll<HTMLElement>('[data-p]')].map((e) => [e.dataset.p!, e]))
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    const seed = Math.random() * 5000
    let raf = 0, last = 0, mouth = 1, blink = 1500 + Math.random() * 2500
    const set = (id: string, tr: string) => { if (parts[id]) parts[id].style.transform = tr }
    const draw = (n: number) => {
      raf = requestAnimationFrame(draw)
      const dt = n - last
      if (dt < 30) return
      last = n
      const t = (n + seed) / 1000
      const amp = talks ? level() : -1
      mouth += ((amp < 0 ? 1 : 0.28 + amp * 0.95) - mouth) * 0.55
      set('mouth', `scale(${amp < 0 ? 1 : 1 - amp * 0.1},${mouth.toFixed(3)})`)
      if (calm.matches) return
      blink -= dt
      const shut = blink < 0 ? '1' : '0'
      if (blink < -140) blink = 2600 + Math.random() * 3000
      for (const k of ['lidL', 'lidR']) if (parts[k]) parts[k].style.opacity = shut
      const talk = Math.max(0, amp)
      el.style.transform = `scale(${(1 - 0.006 * Math.sin(t * 2)).toFixed(4)},${(1 + 0.012 * Math.sin(t * 2) + (r ? 0 : talk * 0.03)).toFixed(4)})`
      set('head', `rotate(${(1.8 * Math.sin(t * 0.9) + 2.4 * Math.sin(t * 5) * talk).toFixed(2)}deg)`)
      const lag = 5 * Math.sin(t * 0.9 - 0.7) + (amp > 0 ? 4 * Math.sin(t * 7) : 0)
      for (const k of ['antL', 'earL']) set(k, `rotate(${lag.toFixed(2)}deg)`)
      for (const k of ['antR', 'earR']) set(k, `rotate(${(-lag).toFixed(2)}deg)`)
      set('tail', `rotate(${(9 * Math.sin(t * 2.3)).toFixed(2)}deg)`)
      const w = (n - waveAt.current) / 1000
      const up = w < 0 || w > 2.6 ? 0 : Math.min(1, w * 4, (2.6 - w) * 3)
      set('armR', `rotate(${(-2.5 * Math.sin(t * 2) - up * (72 + 13 * Math.sin(w * 13))).toFixed(2)}deg)`)
      set('armL', `rotate(${(2.5 * Math.sin(t * 2 + 0.4) + 9 * talk).toFixed(2)}deg)`)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [who, talks, r])

  const img = (p: Part) => (
    <img key={p.id} data-p={p.id === 'head' ? 'face' : p.id} src={`/art/${who}-${p.id}.webp`} alt="" draggable={false}
      style={{ left: p.x + '%', top: p.y + '%', width: p.w + '%', height: p.h + '%', transformOrigin: `${p.ox}% ${p.oy}%`, opacity: p.id.startsWith('lid') ? 0 : 1 }} />
  )
  return (
    <div className="mascot" ref={root} dir="ltr" role="img" aria-label={ANIMAL_NAMES[who]}>
      {r ? (
        <>
          {r.parts.filter((p) => p.z < 4).map(img)}
          <div className="mascot-head" data-p="head" style={{ transformOrigin: `${r.neck[0]}% ${r.neck[1]}%` }}>{r.parts.filter((p) => p.z >= 4).map(img)}</div>
        </>
      ) : <img className="whole" src={`/art/${who}.webp`} alt="" draggable={false} />}
    </div>
  )
}
