import { create } from 'zustand'

// Printing on every insert is the same silver-white. A second color splits the ring in two.
export const BEZELS = {
  emerald: { label: 'Emerald', color: '#046A4D' },
  crimson: { label: 'Crimson red', color: '#9E1B24' },
  split: { label: 'Blue / red split', color: '#0E2F5E', second: '#A61C24' }, // top half 45-0-15, bottom half 15-30-45
  slate: { label: 'Slate gray', color: '#4E555E' },
  obsidian: { label: 'Obsidian black', color: '#111315' },
}

// `metal` lifts the sunray sheen on the colored dials; jet black stays matte.
export const DIALS = {
  black: { label: 'Jet black', color: '#0B0D0E', metal: 0.5 },
  navy: { label: 'Sunburst navy', color: '#0C2240', metal: 0.72 },
  gray: { label: 'Sunburst anthracite', color: '#3A4048', metal: 0.78 },
  green: { label: 'Deep forest green', color: '#073B2C', metal: 0.72 },
}

// Interface state. Anything that changes every frame lives in `rt` below instead.
export const useStore = create((set) => ({
  mode: 'story', // 'story' follows the scroll, 'explore' is free orbit
  atEnd: false, // the last chapter unlocks orbiting without leaving the story
  chapter: 0,
  lume: false,
  sound: true,
  bezel: 'emerald',
  dial: 'black',
  explode: 0,
  clicks: 0,
  crown: 0, // 0 in, 1 date, 2 time
  ready: false,
  set,
}))

export const rt = {
  progress: 0,
  speed: 0, // how fast progress is changing, per second
  frame: null, // sampled timeline values
  explode: 0, // what the watch is showing right now, 0..1
  lume: 0,
  deep: 0,
  dragging: false,
  snap: false, // skip damping (reduced motion and still renders)
  strap: 0, // phones only: 0 on the watch, 1 taken off for the exploded view
  warm: false, // every part has been drawn once, so nothing has to load mid-scroll
  inside: false, // the caliber is in view
  nodes: null,
}

export const damp = (a, b, lambda, dt) => (rt.snap ? b : b + (a - b) * Math.exp(-lambda * dt))

// Critically damped follow. It keeps its own speed, so it eases into a move as well as out of it, and it behaves
// the same at 60 and 120 frames a second. `m` is { x, v }; `rate` is how quickly it catches up.
export function glide(m, goal, rate, dt) {
  if (rt.snap || m.x === null) {
    m.x = goal
    m.v = 0
    return goal
  }
  const e = m.x - goal
  const t = (m.v + rate * e) * dt
  const k = Math.exp(-rate * dt)
  m.x = goal + (e + t) * k
  m.v = (m.v - rate * t) * k
  return m.x
}

export const isFree = (s) => s.mode === 'explore' || s.atEnd
