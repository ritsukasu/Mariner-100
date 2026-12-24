import { useStore } from '../store.js'

let ctx = null
let takes = null
let last = -1

// One detent, shaped to measurements of a real dive-watch bezel: a dry, bright snap with almost all of
// its energy above 4 kHz, most of it gone within 5 ms, and only a faint thud below 200 Hz.
// Each band is a cluster of random partials, scaled to the energy measured in that band.
// Six takes, with small random differences, keep a fast turn sounding natural.
const BANDS = [[70, 200, -9, 5], [450, 1500, -14, 1.6], [1500, 4000, -7, 2.4], [4000, 6500, -0.2, 2.9], [6500, 9500, 1.8, 2.9], [9500, 13000, 4.5, 2.7], [13000, 16000, 7.3, 2.6], [16000, 18500, -10, 1.5]]

function renderTake(rate, seed) {
  let s = seed * 7919 + 17
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const n = Math.floor(rate * 0.045)
  const out = new Float32Array(n)
  // the pawl drops, then chatters twice as it settles in the next gap
  const taps = [[0, 1], [1.5 + rnd() * 1.2, 0.2 + rnd() * 0.16], [3.6 + rnd() * 1.6, 0.14 + rnd() * 0.12]]
  for (const [lo, hi, db, decay] of BANDS) {
    const partials = Array.from({ length: hi < 500 ? 4 : 36 }, () => [2 * Math.PI * (lo + (hi - lo) * rnd()), 2 * Math.PI * rnd()])
    const band = new Float32Array(n)
    let energy = 0
    for (let i = 0; i < n; i++) {
      const ms = (i / rate) * 1000
      let env = 0
      for (const [at, level] of taps) {
        const t = ms - at
        if (t >= 0) env += level * Math.min(1, t / 0.06) * (0.72 * Math.exp(-t / 0.42) + 0.28 * Math.exp(-t / decay))
      }
      if (env < 1e-5) continue
      let v = 0
      for (const [w, phase] of partials) v += Math.sin((w * i) / rate + phase)
      band[i] = v * env
      energy += band[i] * band[i]
    }
    const gain = Math.sqrt(10 ** ((db + (rnd() - 0.5) * 2) / 10) / energy)
    for (let i = 0; i < n; i++) out[i] += band[i] * gain
  }
  let peak = 0
  for (const v of out) peak = Math.max(peak, Math.abs(v))
  for (let i = 0; i < n; i++) out[i] /= peak
  return out
}

export function tick() {
  if (!useStore.getState().sound || !navigator.userActivation?.hasBeenActive) return
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume()
    takes ??= [1, 2, 3, 4, 5, 6].map((seed) => {
      const data = renderTake(ctx.sampleRate, seed)
      const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate)
      buffer.copyToChannel(data, 0)
      return buffer
    })
    let pick = Math.floor(Math.random() * 5)
    if (pick >= last) pick++
    last = pick
    const gain = new GainNode(ctx, { gain: 0.4 + Math.random() * 0.2 })
    const source = new AudioBufferSourceNode(ctx, { buffer: takes[pick] })
    source.connect(gain).connect(ctx.destination)
    source.start()
  } catch {
    // no audio device: the bezel still turns
  }
}
