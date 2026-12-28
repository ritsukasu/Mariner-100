import { useEffect } from 'react'
import Lenis from 'lenis'
import { glide, rt, useStore } from '../store.js'
import { CHAPTERS, chapterAt } from './keyframes.js'

let lenis = null
let span = 1
const range = () => span
const measure = () => (span = Math.max(1, document.documentElement.scrollHeight - innerHeight))

export function scrollToProgress(p) {
  const y = p * range()
  // eases in and out, and takes longer for a longer trip
  const trip = Math.abs(p - rt.progress)
  if (lenis) lenis.scrollTo(y, { duration: 1.4 + 2.2 * trip, easing: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2), force: true })
  else scrollTo(0, y)
}

// Lenis smooths the wheel; its position becomes rt.progress. Text panels fade at chapter edges.
export function useScrollProgress() {
  const mode = useStore((s) => s.mode)

  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    rt.snap = rt.snap || calm
    if (!calm) lenis = new Lenis({ lerp: 0.18, wheelMultiplier: 0.9 })
    const panels = [...document.querySelectorAll('[data-panel]')]
    const marker = document.getElementById('gauge-marker')
    const depth = document.getElementById('gauge-depth')
    const steps = [...document.querySelectorAll('.steps i')]
    const touch = matchMedia('(pointer: coarse)').matches
    const seen = new ResizeObserver(() => (measure(), sizeTrack()))
    seen.observe(document.body)
    addEventListener('resize', measure)
    measure()
    const shown = panels.map(() => -1)
    const pace = { x: null, v: 0 }
    let gauge = -1
    let metres = -1
    let track = 0
    const sizeTrack = () => (track = marker.parentElement.clientHeight)
    seen.observe(marker.parentElement)
    sizeTrack()
    let last = performance.now()
    let raf = 0
    const loop = (t) => {
      raf = requestAnimationFrame(loop)
      lenis?.raf(t)
      const dt = Math.min((t - last) / 1000, 0.12)
      last = t
      // Wheel notches and touch moves both arrive in steps. Following them with a glide means the picture
      // never changes speed suddenly, whatever the input device does.
      const goal = Math.min(Math.max(scrollY / range(), 0), 1)
      let p = glide(pace, goal, touch ? 22 : 30, dt)
      if (Math.abs(goal - p) < 0.00001 && Math.abs(pace.v) < 0.0001) p = glide(Object.assign(pace, { x: null }), goal, 1, dt)
      p = Math.min(Math.max(p, 0), 1)
      rt.progress = p
      rt.speed = pace.v
      const s = useStore.getState()
      const chapter = chapterAt(p + 0.004)
      const atEnd = p > 0.945
      if (chapter !== s.chapter || atEnd !== s.atEnd) useStore.setState({ chapter, atEnd })
      panels.forEach((el, i) => {
        const { from, to } = CHAPTERS[i]
        const fadeIn = i === 0 ? 1 : Math.min(Math.max((p - from - 0.004) / 0.03, 0), 1)
        const fadeOut = i === CHAPTERS.length - 1 ? 1 : Math.min(Math.max((to - 0.004 - p) / 0.03, 0), 1)
        const o = s.mode === 'explore' ? 0 : Math.min(fadeIn, fadeOut)
        if (o === shown[i]) return
        shown[i] = o
        el.style.opacity = o
        el.style.visibility = o < 0.01 ? 'hidden' : 'visible'
      })
      if (p === gauge) return
      gauge = p
      steps.forEach((el, i) => el.style.setProperty('--p', Math.min(Math.max((p - CHAPTERS[i].from) / (CHAPTERS[i].to - CHAPTERS[i].from), 0), 1).toFixed(4)))
      if (touch && innerWidth < 820) return
      marker.style.transform = `translateY(${(p * track).toFixed(2)}px)`
      const m = Math.round(p * 200)
      if (m !== metres) depth.textContent = `${(metres = m)} m`
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      seen.disconnect()
      removeEventListener('resize', measure)
      lenis?.destroy()
      lenis = null
    }
  }, [])

  // Free inspection owns the wheel, so the page holds still until the story resumes.
  useEffect(() => {
    const locked = mode === 'explore'
    document.documentElement.classList.toggle('locked', locked)
    if (locked) lenis?.stop()
    else lenis?.start()
  }, [mode])
}
