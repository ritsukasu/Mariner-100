import { useEffect } from 'react'
import Lenis from 'lenis'
import { rt, useStore } from '../store.js'
import { CHAPTERS, chapterAt } from './keyframes.js'

let lenis = null
let span = 1
const range = () => span
const measure = () => (span = Math.max(1, document.documentElement.scrollHeight - innerHeight))

export function scrollToProgress(p) {
  const y = p * range()
  if (lenis) lenis.scrollTo(y, { duration: 1.8, force: true })
  else scrollTo(0, y)
}

// Lenis smooths the wheel; its position becomes rt.progress. Text panels fade at chapter edges.
export function useScrollProgress() {
  const mode = useStore((s) => s.mode)

  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    rt.snap = rt.snap || calm
    if (!calm) lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 })
    const panels = [...document.querySelectorAll('[data-panel]')]
    const marker = document.getElementById('gauge-marker')
    const depth = document.getElementById('gauge-depth')
    const steps = [...document.querySelectorAll('.steps i')]
    const touch = matchMedia('(pointer: coarse)').matches
    const seen = new ResizeObserver(measure)
    seen.observe(document.body)
    addEventListener('resize', measure)
    measure()
    const shown = panels.map(() => -1)
    let gauge = -1
    let last = performance.now()
    let raf = 0
    const loop = (t) => {
      raf = requestAnimationFrame(loop)
      lenis?.raf(t)
      const dt = Math.min((t - last) / 1000, 0.05)
      last = t
      // Lenis only smooths the wheel. Touch scrolling arrives in steps, so ease towards it here.
      const goal = Math.min(Math.max(scrollY / range(), 0), 1)
      const near = Math.abs(goal - rt.progress) < 0.00002
      const p = !touch || rt.snap || near ? goal : rt.progress + (goal - rt.progress) * (1 - Math.exp(-7.5 * dt))
      rt.progress = p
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
      marker.style.transform = `translateY(${p * marker.parentElement.clientHeight}px)`
      depth.textContent = `${Math.round(p * 200)} m`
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
