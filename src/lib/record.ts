import { audioCtx, setRecording } from './audio'

/** הקלטה מהמיקרופון. stop מחזיר WAV בערוץ אחד, 16kHz: פורמט אחיד, בלי פרטי מכשיר. */
export async function record(): Promise<{ stop: () => Promise<Blob>; cancel: () => void }> {
  setRecording(true)
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false } })
  } catch (e) { setRecording(false); throw e }
  const rec = new MediaRecorder(stream), parts: Blob[] = []
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
  const release = () => { stream.getTracks().forEach((t) => t.stop()); setRecording(false) }
  const ended = new Promise<void>((r) => { rec.onstop = () => { release(); r() } })
  rec.start()
  const stop = () => { if (rec.state !== 'inactive') rec.stop() }
  return {
    cancel: stop,
    stop: async () => {
      stop()
      await ended
      const raw = await new Blob(parts, { type: rec.mimeType }).arrayBuffer()
      return toWav(await new OfflineAudioContext(1, 1, 16000).decodeAudioData(raw))
    },
  }
}

function toWav(b: AudioBuffer): Blob {
  const n = b.length, d = new DataView(new ArrayBuffer(44 + n * 2))
  const chans = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i))
  const w = (o: number, s: string) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true)
  d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 16000, true); d.setUint32(28, 32000, true)
  d.setUint16(32, 2, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const v = chans.reduce((a, c) => a + c[i], 0) / chans.length
    d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true)
  }
  return new Blob([d.buffer], { type: 'audio/wav' })
}

let playing: AudioBufferSourceNode | null = null
export function stopPlaying() { try { playing?.stop() } catch { /* */ } playing = null }
/** ניגון דרך השמע המשותף, שכבר נפתח בנגיעה */
export async function play(data: Blob | Promise<Blob>) {
  const ctx = audioCtx()
  if (!ctx) return
  if (ctx.state !== 'running') void ctx.resume()
  const buf = await ctx.decodeAudioData(await (await data).arrayBuffer())
  stopPlaying()
  playing = ctx.createBufferSource()
  playing.buffer = buf
  playing.connect(ctx.destination)
  playing.start()
}
