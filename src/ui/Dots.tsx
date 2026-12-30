import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

/** נקודות ההתקדמות בראש המשחק */
export default function Dots({ total, done }: { total: number; done: number }) {
  const [el, set] = useState<HTMLElement | null>(null)
  useEffect(() => set(document.getElementById('dots')), [])
  return el && createPortal(<div className="dots" role="img" aria-label={`${done} מתוך ${total}`}>{Array.from({ length: total }, (_, i) => <span key={i} className={i < done ? 'on' : i === done ? 'now' : ''} />)}</div>, el)
}
