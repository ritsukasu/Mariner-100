import { useStore } from '../store.js'

let ctx = null
const sets = {}

// One detent, shaped to measurements of a real dive-watch bezel: a dry, bright snap with almost all of
// its energy above 4 kHz, most of it gone within 5 ms, and only a faint thud below 200 Hz.
// Each band is a cluster of random partials, scaled to the energy measured in that band.
// Six takes, with small random differences, keep a fast turn sounding natural.
const BEZEL = { gain: 0.4, length: 0.045, taps: [[0, 1], [1.5, 0.2, 1.2], [3.6, 0.14, 1.6]], bands: [[70, 200, -9, 5], [450, 1500, -14, 1.6], [1500, 4000, -7, 2.4], [4000, 6500, -0.2, 2.9], [6500, 9500, 1.8, 2.9], [9500, 13000, 4.5, 2.7], [13000, 16000, 7.3, 2.6], [16000, 18500, -10, 1.5]] }

// The crown is a smaller, duller mechanism inside the case, so it has its own sounds.
// Date: a light finger spring dropping into the next tooth of the wheel.
const DATE = { gain: 0.13, length: 0.04, taps: [[0, 0.35], [4.5, 1, 1]], bands: [[350, 900, -5, 4], [900, 2200, 1, 3], [2200, 4200, 0, 1.6], [4200, 7000, -11, 0.9]] }
// Pulling to a stop: the setting lever slips over its detent.
const OUT = { gain: 0.26, length: 0.09, taps: [[0, 0.3], [11, 1, 2]], bands: [[140, 420, 1, 9], [420, 1300, 2, 6], [1300, 3000, -3, 2.6], [3000, 5500, -12, 1.2]] }
// Pushing home: a low, soft thud against the gasket.
const IN = { gain: 0.32, length: 0.11, taps: [[0, 1], [7, 0.25, 2]], bands: [[90, 260, 5, 14], [260, 800, 1, 7], [800, 2200, -8, 2.4]] }

function renderTake(rate, seed, { bands, taps: marks, length }) {
  let s = seed * 7919 + 17
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const n = Math.floor(rate * length)
  const out = new Float32Array(n)
  // each mark is [ms, level, drift]: on the bezel the pawl drops, then chatters twice as it settles
  const taps = marks.map(([at, level, drift = 0]) => [at + rnd() * drift, drift ? level * (1 + rnd() * 0.8) : level])
  for (const [lo, hi, db, decay] of bands) {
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

function play(name, sound) {
  if (!useStore.getState().sound || !navigator.userActivation?.hasBeenActive) return
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume()
    const set = (sets[name] ??= { last: -1 })
    set.takes ??= [1, 2, 3, 4, 5, 6].map((seed) => {
      const data = renderTake(ctx.sampleRate, seed, sound)
      const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate)
      buffer.copyToChannel(data, 0)
      return buffer
    })
    let pick = Math.floor(Math.random() * 5)
    if (pick >= set.last && set.last >= 0) pick++
    set.last = pick
    const gain = new GainNode(ctx, { gain: sound.gain * (1 + Math.random() * 0.5) })
    const source = new AudioBufferSourceNode(ctx, { buffer: set.takes[pick] })
    source.connect(gain).connect(ctx.destination)
    source.start()
  } catch {
    // no audio device: the parts still move
  }
}

export const tick = () => play('bezel', BEZEL)
export const dateClick = () => play('date', DATE)
export const crownOut = () => play('out', OUT)
export const crownIn = () => play('in', IN)
