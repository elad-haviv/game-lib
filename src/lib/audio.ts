// שמע והקראה שעובדים גם באייפון.
// iOS דורש: (1) לפתוח את השמע בתוך נגיעה של המשתמש, (2) לא לקרוא ל-cancel ומיד אחריו speak,
// (3) לבחור קול עברי במפורש, (4) לעקוף את מתג השקט — אחרת Web Audio מושתק.

let ctx: AudioContext | null = null
let unlocked = false
let recording = false
let heVoice: SpeechSynthesisVoice | null = null
let keep: SpeechSynthesisUtterance | null = null // שמירת הפניה — Safari זורק הקראות שנאספו בזבל

const hasSpeech = () => typeof window !== 'undefined' && 'speechSynthesis' in window

function pickVoice() {
  if (!hasSpeech()) return
  const vs = speechSynthesis.getVoices()
  heVoice = vs.find((v) => v.lang?.toLowerCase().startsWith('he')) ?? null
}
if (hasSpeech()) {
  pickVoice()
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice)
}

// קובץ WAV שקט קצר — ניגון שלו ב-<audio> מעביר את iOS למצב "ניגון" שלא מושתק במתג השקט
function silentWavUrl() {
  const n = 800
  const buf = new ArrayBuffer(44 + n * 2)
  const d = new DataView(buf)
  const w = (o: number, s: string) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ')
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true)
  d.setUint32(24, 8000, true); d.setUint32(28, 16000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true)
  w(36, 'data'); d.setUint32(40, n * 2, true)
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
}

/** לקרוא בתוך מטפל נגיעה/לחיצה. בטוח לקרוא שוב ושוב. */
export function unlockAudio() {
  try {
    // iOS 17+: שמע אתר כ"ניגון מדיה" — לא מושפע ממתג השקט
    const nav = navigator as Navigator & { audioSession?: { type: string } }
    if (nav.audioSession) nav.audioSession.type = recording ? 'play-and-record' : 'playback'
  } catch { /* */ }
  try {
    ctx ??= new AudioContext()
    if (ctx.state !== 'running') ctx.resume()
  } catch { /* */ }
  if (unlocked) return
  unlocked = true
  try {
    const a = new Audio(silentWavUrl())
    a.setAttribute('playsinline', '')
    a.play().catch(() => {})
  } catch { /* */ }
  try {
    // צליל ריק דרך Web Audio כדי "להעיר" את ה-AudioContext באייפון
    if (ctx) {
      const b = ctx.createBuffer(1, 1, 22050)
      const s = ctx.createBufferSource()
      s.buffer = b
      s.connect(ctx.destination)
      s.start(0)
    }
  } catch { /* */ }
  try {
    // הקראה ריקה בתוך הנגיעה — פותחת את ההקראה להמשך
    if (hasSpeech()) {
      const u = new SpeechSynthesisUtterance(' ')
      u.volume = 0
      speechSynthesis.speak(u)
    }
  } catch { /* */ }
}

/** בזמן הקלטה באייפון השמע חייב להיות במצב שמאפשר מיקרופון */
export function setRecording(on: boolean) { recording = on; unlockAudio() }

// פתיחה אוטומטית בנגיעה הראשונה בכל מקום בדף
if (typeof window !== 'undefined') {
  const once = () => unlockAudio()
  window.addEventListener('pointerdown', once, { capture: true })
  window.addEventListener('touchend', once, { capture: true })
}

export function tone(notes: [number, number][], type: OscillatorType = 'sine', vol = 0.18) {
  try {
    ctx ??= new AudioContext()
    if (ctx.state !== 'running') ctx.resume()
    let t = ctx.currentTime + 0.02
    for (const [freq, dur] of notes) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = type
      o.frequency.value = freq
      g.gain.setValueAtTime(vol, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + dur)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + dur)
      t += dur * 0.8
    }
  } catch { /* אין שמע */ }
}

// טקסט להקראה: "ל-10" → "ל 10" כדי שההקראה לא תאמר "מינוס"
const sayable = (t: string) => t.replace(/-(?=\d)/g, ' ').replace(/[?!.]/g, '')

export function speak(text: string) {
  if (!hasSpeech()) return
  try {
    if (!heVoice) pickVoice()
    const u = new SpeechSynthesisUtterance(sayable(text))
    u.lang = heVoice?.lang ?? 'he-IL'
    if (heVoice) u.voice = heVoice
    u.rate = 0.9
    keep = u
    const busy = speechSynthesis.speaking || speechSynthesis.pending
    if (busy) {
      speechSynthesis.cancel()
      // ב-Safari קריאה ל-speak מיד אחרי cancel נבלעת בשקט
      setTimeout(() => speechSynthesis.speak(u), 120)
    } else {
      speechSynthesis.speak(u)
    }
  } catch { /* */ }
}

export function stopSpeaking() {
  try { if (hasSpeech()) speechSynthesis.cancel() } catch { /* */ }
}

export const canSpeak = () => hasSpeech()
export const keepRef = () => keep

/** ה-AudioContext המשותף, כדי שגם ההקלטות ינגנו דרך השמע שנפתח בנגיעה */
export function audioCtx(): AudioContext | null {
  try { ctx ??= new AudioContext() } catch { /* */ }
  return ctx
}

export const sfx = {
  tap: () => tone([[660, 0.06]], 'triangle', 0.08),
  ok: () => tone([[523, 0.12], [659, 0.12], [784, 0.22]], 'sine', 0.12),
  bad: () => tone([[294, 0.18]], 'triangle', 0.08),
  win: () => tone([[523, 0.14], [659, 0.14], [784, 0.14], [1047, 0.4]], 'sine', 0.14),
}
