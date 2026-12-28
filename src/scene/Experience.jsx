import { Suspense, lazy, use, useCallback, useEffect, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { rt, useStore } from '../store.js'
import { crown, shownSeconds } from '../watch/crown.js'
import { loadWatch } from '../watch/loadWatch.js'
import { Watch } from '../watch/Watch.jsx'
import { Backdrop, Studio } from './Studio.jsx'
import { CalloutTracker } from './Callouts.jsx'
import { Director } from './Director.jsx'

const model = loadWatch()
const glow = () => import('./Post.jsx')
const Post = lazy(glow)
const TEST = import.meta.env.MODE === 'test'

function Model({ measured }) {
  const { root, text } = use(model)
  const get = useThree((s) => s.get)
  const drawn = useRef(0)
  const compiled = useRef(TEST)
  // Compile every shader side by side first. Drawing straight away would build them one after another.
  useEffect(() => {
    if (compiled.current) return
    const { gl, scene, camera } = get()
    root.visible = false
    const show = () => {
      root.visible = compiled.current = true
    }
    gl.compileAsync(scene, camera).then(show, show)
  }, [get, root])
  useFrame(() => {
    // The first two frames draw every part, very small and behind the loading screen. Shaders and textures are
    // ready after that, so scrolling to a new part never has to wait for them.
    if (rt.warm || !compiled.current) return
    const { scene } = get()
    if (drawn.current === 0) scene.traverse((o) => o.isMesh && ((o.userData.cull = o.frustumCulled), (o.frustumCulled = false)))
    if (++drawn.current < 2) return
    scene.traverse((o) => o.isMesh && o.userData.cull !== undefined && (o.frustumCulled = o.userData.cull))
    rt.warm = true
    if (!TEST) measured(get())
    useStore.setState({ ready: true })
  })
  return <Watch root={root} text={text} />
}

// The glow needs a full-screen pass, the heaviest thing on the page, and only night lume shows it. It stays off until then,
// and its code loads once the watch is on screen.
function Glow({ lite }) {
  const lume = useStore((s) => s.lume)
  const ready = useStore((s) => s.ready)
  const [on, setOn] = useState(false)
  useEffect(() => void (ready && glow()), [ready])
  useEffect(() => {
    if (lume) return void setOn(true)
    const t = setTimeout(() => setOn(false), 1500)
    return () => clearTimeout(t)
  }, [lume])
  return on ? <Suspense fallback={null}><Post lite={lite} /></Suspense> : null
}

const FLOOR = 0.75 // lowest resolution, as a share of CSS pixels
const WARMUP = 0.1 // the hidden first frames only compile shaders and upload textures, so they can be tiny

// Draws a few frames behind the loading screen, timed right up to the last pixel, and picks a resolution this device
// can hold at 60 frames a second. `max` is as sharp as it is allowed to go.
function pickDpr({ gl, scene, camera }, max) {
  const now = Math.min(devicePixelRatio, 1)
  gl.setPixelRatio(now)
  const ctx = gl.getContext()
  const px = new Uint8Array(4)
  const draw = () => (gl.render(scene, camera), ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px))
  draw()
  let ms = Infinity
  for (let i = 0; i < 4 && (i === 0 || ms < 24); i++) {
    const t = performance.now()
    draw()
    ms = Math.min(ms, performance.now() - t)
  }
  return Math.min(Math.max(now * Math.sqrt(8 / ms), FLOOR), max)
}

// Decides when to draw. Full rate while anything moves; otherwise only when the seconds hand steps, eight times a
// second, so a phone stays cool and has power to spare for the next swipe. It also watches the frame rate during
// movement and lowers the resolution as soon as the device falls behind.
function Pacer({ setDpr }) {
  const get = useThree((s) => s.get)
  useEffect(() => {
    if (TEST) return
    let until = performance.now() + 6000
    let last = 0
    let step = -1
    let slow = 0
    let pace = 16
    let trial = null
    let settled = false
    let raf = 0
    let seen = ''
    const wake = () => (until = performance.now() + 1800)
    const events = ['pointerdown', 'pointermove', 'wheel', 'touchmove', 'scroll', 'keydown', 'resize', 'input']
    for (const e of events) addEventListener(e, wake, { passive: true, capture: true })
    const off = useStore.subscribe(wake)
    const loop = (t) => {
      raf = requestAnimationFrame(loop)
      const { camera, invalidate } = get()
      const { x, y, z } = camera.position
      const now = [x, y, z, rt.explode, rt.lume, rt.curl ?? 0, rt.crown ?? 0, crown.turn].map((v) => v.toFixed(3)).join()
      if (now !== seen || Math.abs(rt.speed) > 1e-4) wake()
      seen = now
      const moving = t < until
      if (rt.warm && (moving || rt.inside)) {
        const ms = t - last
        // a single long frame is a hiccup; several close together mean the picture is too big
        if (ms < 400 && !settled) {
          pace += (ms - pace) * 0.12
          slow = ms > 21 ? slow + 1 : Math.max(0, slow - 0.34)
          if (trial && ++trial.frames > 30) {
            // no faster with fewer pixels: something else sets the pace, such as battery saver, so go back to sharp
            if (pace > trial.pace * 0.9) (settled = true), setDpr(trial.dpr)
            trial = null
            slow = 0
          } else if (!trial && slow > 10) {
            const { dpr } = get().viewport
            if (dpr <= FLOOR) settled = true
            else (trial = { dpr, pace, frames: 0 }), setDpr(Math.max(FLOOR, dpr * 0.8))
          }
        }
      }
      last = t
      const beat = Math.floor(shownSeconds() * 8)
      if (moving || rt.inside || !rt.warm || beat !== step) invalidate()
      step = beat
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      off()
      for (const e of events) removeEventListener(e, wake, { capture: true })
    }
  }, [get, setDpr])
  return null
}

export function Experience() {
  const [lite] = useState(() => matchMedia('(pointer: coarse)').matches || innerWidth < 820)
  const max = Math.min(devicePixelRatio, lite ? 1.75 : 2)
  const [dpr, setDpr] = useState(WARMUP)
  const measured = useCallback((state) => setDpr(pickDpr(state, max)), [max])
  return (
    <Canvas shadows="percentage" dpr={TEST ? 1 : dpr} frameloop={TEST ? 'never' : 'demand'}
      camera={{ fov: 28, near: 0.5, far: 80, position: [-6, 2, 9] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={(state) => {
        state.gl.debug.checkShaderErrors = !import.meta.env.PROD // reading the log makes the browser wait for each shader
        if (TEST) window.__stage = { state, rt, useStore }
      }}>
      <Pacer setDpr={setDpr} />
      <Director />
      <Backdrop />
      <Studio lite={lite} />
      <Suspense fallback={null}>
        <Model measured={measured} />
      </Suspense>
      <CalloutTracker />
      <Glow lite={lite} />
    </Canvas>
  )
}
