import { useStore } from '../store.js'
import { dateClick, crownOut, crownIn } from '../lib/tick.js'

// Crown positions: 0 screwed in, 1 sets the date, 2 sets the time and stops the seconds hand.
const TAU = Math.PI * 2
const DAY = 864e5
const DETENT = TAU / 8 // one date per eighth of a turn
const HOUR = 36e5 // one full turn moves the hands by an hour

const calendar = (t) => {
  const d = new Date(t)
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY)
}

// The date wheel leaves the factory on 1. From there it steps at midnight or when it is set by hand.
const fresh = () => ({ date: 1, day: calendar(Date.now()) })
let anchor = fresh()

let offset = 0 // how far the watch has been set from the system clock
let held = null // the time on the dial while the seconds are stopped
let drift = 0 // setting the time moves only the hour and minute hands, so the seconds keep their own offset
let days = 0 // dates clicked by hand since then
let carry = 0

export const crown = { turn: 0, pull: null } // angle turned so far, and the live position during a drag

export const shownTime = () => held ?? Date.now() + offset
export const shownSeconds = () => ((((shownTime() + drift) % 6e4) + 6e4) % 6e4) / 1000
// a 31 day wheel, like the real thing
export const shownDate = () => {
  const t = shownTime()
  const n = anchor.date - 1 + calendar(t) - anchor.day + days
  return (((n % 31) + 31) % 31) + 1
}

export function setCrown(stage) {
  const was = useStore.getState().crown
  if (stage === was) return
  if (stage === 2) held = shownTime()
  else if (held !== null) {
    offset = held - Date.now()
    held = null
  }
  carry = 0
  useStore.setState({ crown: stage })
  if (stage > was) crownOut()
  else crownIn()
}

// gear scales how far the hands move for the same turn of the crown
export function turnCrown(angle, gear = 1) {
  const stage = useStore.getState().crown
  if (!stage) return
  crown.turn += angle
  if (stage === 2) {
    const moved = (angle / TAU) * HOUR * gear
    held += moved
    drift -= moved
    return
  }
  carry += angle
  const n = Math.trunc(carry / DETENT + Math.sign(carry) * 1e-6)
  if (!n) return
  carry -= n * DETENT
  days -= n // turning the near side down brings up the next date
  dateClick()
}

export const step = (dir) => turnCrown(dir * (useStore.getState().crown === 1 ? -DETENT : TAU / 60))
export const sweep = (minutes) => turnCrown((minutes * TAU) / 60)

export function resetWatch() {
  setCrown(0)
  offset = drift = days = 0
  anchor = fresh()
}
