// The whole film in one table. Each track is [scroll position, value] pairs and is read with a
// monotone cubic, so moves flow through keys without stopping or overshooting.
export const CHAPTERS = [
  { id: 'arrival', name: 'Arrival', from: 0, to: 0.2 },
  { id: 'bezel', name: 'Bezel', from: 0.2, to: 0.4 },
  { id: 'anatomy', name: 'Anatomy', from: 0.4, to: 0.65 },
  { id: 'pressure', name: 'Pressure', from: 0.65, to: 0.85 },
  { id: 'playground', name: 'Playground', from: 0.85, to: 1 },
]

const TRACKS = {
  // camera: orbit angles in radians, distance and look-at target in scene units (1 = 10 mm)
  azimuth: [[0, -0.62], [0.12, -0.2], [0.2, 0.3], [0.25, 0.42], [0.31, -0.15], [0.38, -0.6], [0.44, 0.35], [0.49, 1.0], [0.56, 1.12], [0.61, 2.25], [0.63, 2.4], [0.7, 2.95], [0.76, 3.3], [0.82, 0.98], [0.87, 0.35], [0.93, -0.35], [1, -0.35]],
  elevation: [[0, 0.16], [0.12, 0.05], [0.2, -0.3], [0.25, -0.72], [0.31, -0.86], [0.38, -0.6], [0.44, 0.05], [0.49, 0.24], [0.56, 0.2], [0.62, 0.1], [0.7, 0.06], [0.76, -0.04], [0.82, 0.3], [0.87, 0.05], [0.93, 0.18], [1, 0.18]],
  distance: [[0, 11.4], [0.12, 10.6], [0.2, 9.4], [0.25, 8.4], [0.31, 8.0], [0.38, 8.8], [0.44, 13], [0.49, 19], [0.56, 19], [0.61, 13.5], [0.63, 13], [0.7, 11.2], [0.76, 10.8], [0.82, 6.8], [0.87, 10.5], [0.93, 14], [1, 14]],
  targetX: [[0, 0], [0.2, 0], [0.25, 0.5], [0.31, 0], [0.38, -0.5], [0.44, 0], [0.76, 0], [0.82, 2.0], [0.87, 0], [1, 0]],
  targetY: [[0, 0], [0.12, 0], [0.2, -0.6], [0.25, -1.35], [0.31, -1.45], [0.38, -1.2], [0.44, 0], [0.76, 0], [0.82, -0.1], [0.87, 0], [1, 0]],
  targetZ: [[0, 0], [0.2, 0.2], [0.31, 0.35], [0.44, 0.3], [0.49, 0.45], [0.56, 0.45], [0.61, -0.5], [0.7, -0.2], [0.93, 0], [1, 0]],
  // how far the subject sits right of centre, as a share of the window width
  shift: [[0, 0.19], [0.2, 0.15], [0.26, 0.11], [0.38, 0.11], [0.47, 0.04], [0.6, 0.04], [0.7, 0.15], [0.83, 0.15], [0.92, 0], [1, 0]],
  // watch
  explode: [[0, 0], [0.4, 0], [0.49, 1], [0.625, 1], [0.69, 0], [1, 0]],
  clicks: [[0, 0], [0.2, 0], [0.38, 120], [1, 120]],
  curl: [[0, 0.09], [0.38, 0.09], [0.66, 0.05], [0.78, 0.05], [0.92, 0.1], [1, 0.1]],
  crown: [[0, 0], [0.76, 0], [0.81, 1], [0.845, 0], [1, 0]],
  // light
  studio: [[0, 0.7], [0.12, 0.9], [0.24, 0.52], [0.38, 0.52], [0.47, 1], [0.6, 1], [0.7, 0.9], [0.83, 0.9], [0.92, 1], [1, 1]],
  sweep: [[0, -0.9], [0.12, 0.1], [0.31, 1.1], [0.5, 0.2], [0.7, -0.5], [0.85, 0.3], [1, 0]],
  deep: [[0, 0], [0.63, 0], [0.71, 1], [0.83, 1], [0.91, 0], [1, 0]],
}

function compile(keys) {
  const n = keys.length
  const d = keys.slice(1).map(([x, y], i) => (y - keys[i][1]) / (x - keys[i][0]))
  const m = keys.map((_, i) => {
    if (i === 0 || i === n - 1) return 0
    const [a, b] = [d[i - 1], d[i]]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  return (p) => {
    if (p <= keys[0][0]) return keys[0][1]
    if (p >= keys[n - 1][0]) return keys[n - 1][1]
    let i = 0
    while (p > keys[i + 1][0]) i++
    const [x0, y0] = keys[i]
    const h = keys[i + 1][0] - x0
    const t = (p - x0) / h
    const [t2, t3] = [t * t, t * t * t]
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * keys[i + 1][1] + (t3 - t2) * h * m[i + 1]
  }
}

// Each track is read once into a table and lightly blurred. That rounds off the change of pace at every key,
// which the eye reads as a small jolt, and makes a frame's lookup a single line of arithmetic.
const N = 2000
const REACH = 26 // about 1.3% of the page either side
const WEIGHTS = Array.from({ length: REACH * 2 + 1 }, (_, i) => Math.exp(-0.5 * ((i - REACH) / (REACH / 2.4)) ** 2))
const SUM = WEIGHTS.reduce((a, b) => a + b)
const tables = Object.entries(TRACKS).map(([name, keys]) => {
  const read = compile(keys)
  const raw = Array.from({ length: N + 1 }, (_, i) => read(i / N))
  const out = new Float32Array(N + 2)
  for (let i = 0; i <= N; i++) {
    // the ends keep their exact pose
    const reach = Math.min(REACH, i, N - i)
    let sum = 0
    let all = reach === REACH ? SUM : 0
    for (let k = -reach; k <= reach; k++) {
      sum += raw[i + k] * WEIGHTS[k + REACH]
      if (reach !== REACH) all += WEIGHTS[k + REACH]
    }
    out[i] = sum / all
  }
  out[N + 1] = out[N]
  return [name, out]
})

export function sample(progress, out = {}) {
  const at = Math.min(Math.max(progress, 0), 1) * N
  const i = Math.floor(at)
  const t = at - i
  for (const [name, table] of tables) out[name] = table[i] + (table[i + 1] - table[i]) * t
  return out
}

export const chapterAt = (p) => Math.max(0, CHAPTERS.findLastIndex((c) => p >= c.from))
