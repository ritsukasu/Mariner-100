import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { damp, glide, isFree, rt, useStore } from '../store.js'
import { free as open, isPhone } from '../lib/frame.js'
import { sample } from '../timeline/keyframes.js'

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const smooth = (a, b, x) => ease(Math.min(Math.max((x - a) / (b - a), 0), 1))
// Phones: the camera rolls a quarter turn for the exploded view, so the stack fills the tall screen.
const upright = (p) => (isPhone() ? smooth(0.43, 0.485, p) * (1 - smooth(0.585, 0.64, p)) : 0)
const closer = (p) => (isPhone() ? 1 - 0.2 * smooth(0.86, 0.93, p) : 1)
const ease = (t) => t * t * (3 - 2 * t)

// Reads the timeline once per frame and drives the camera, or hands it to OrbitControls.
export function Director() {
  const { camera, size, gl } = useThree()
  const controls = useRef()
  const free = useStore(isFree)
  const mode = useStore((s) => s.mode)
  const from = useRef(null)
  const wasExplore = useRef(false)
  const blend = useRef(1)
  const shift = useRef([{ x: null, v: 0 }, { x: null, v: 0 }])
  const look = useMemo(() => new THREE.Vector3(), [])
  const sph = useMemo(() => new THREE.Spherical(), [])
  const off = useMemo(() => new THREE.Vector3(), [])

  // Portrait screens need the camera further back to fit the same width.
  const aspect = size.width / size.height
  const wide = aspect < 1.25 ? (1.25 / aspect) ** 0.72 : 1
  const fit = useRef({ x: null, v: 0 })
  const pulled = useRef(null)
  // On phones it also has to fit the height left between the bars and the text.
  const wanted = () => (isPhone() ? Math.max(wide, (0.76 * size.height) / Math.max(open.bottom - open.top, 120)) : wide)

  useEffect(() => {
    if (!free) {
      // coming back to the story: remember where the camera is and glide from there
      sph.setFromVector3(off.copy(camera.position).sub(look))
      from.current = { az: sph.theta, el: Math.PI / 2 - sph.phi, d: sph.radius, t: look.clone() }
      blend.current = 0
    } else if (controls.current) {
      if (useStore.getState().mode === 'story' && !wasExplore.current) {
        // the last chapter always starts from its own pose, even after a jump down the page
        const e = sample(1)
        look.set(e.targetX, e.targetY, e.targetZ)
        camera.position.setFromSphericalCoords(e.distance * wanted() * closer(1), Math.PI / 2 - e.elevation, e.azimuth).add(look)
      }
      controls.current.target.copy(look)
      controls.current.update()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [free])

  useEffect(() => void (wasExplore.current = mode === 'explore'), [mode, free])

  useEffect(() => {
    // the page keeps vertical swipes unless the viewer has asked for free inspection
    // (the controls listen on a wrapper around the canvas and switch touch scrolling off there, so set both)
    const touch = mode === 'explore' ? 'none' : 'pan-y'
    for (const el of [gl.domElement, controls.current?.domElement]) if (el) el.style.touchAction = touch
  }, [mode, free, gl])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.12)
    const f = (rt.frame = sample(rt.progress, rt.frame ?? {}))
    const s = useStore.getState()
    const back = glide(fit.current, wanted(), 7, dt)
    rt.lume = damp(rt.lume, s.lume ? 1 : 0, 3.2, dt)
    rt.deep = damp(rt.deep, s.mode === 'explore' ? 0 : f.deep, 4, dt)

    const roll = free ? 0 : upright(rt.progress)
    rt.strap = free || !isPhone() ? 0 : smooth(0.45, 0.492, rt.progress) * (1 - smooth(0.572, 0.612, rt.progress))
    if (free) {
      if (controls.current) {
        controls.current.enabled = !rt.dragging
        controls.current.dampingFactor = 1 - Math.exp(-4.4 * dt) // same glide at any refresh rate
        controls.current.target.lerp(off.set(0, 0, 0), 1 - Math.exp(-3 * dt))
        look.copy(controls.current.target)
        // on phones, back away while the layers open or the crown is out, so they stay inside the narrow frame
        const room = isPhone() ? 1 + 0.42 * Math.min(Math.max(rt.explode, 0), 1) + 0.05 * (rt.crown ?? 0) : 1
        if (pulled.current !== room) camera.position.sub(look).multiplyScalar(room / (pulled.current ?? 1)).add(look)
        pulled.current = room
      }
    } else {
      pulled.current = null
      let [az, el, d] = [f.azimuth, f.elevation, f.distance * back * closer(rt.progress)]
      if (roll > 0) {
        // the open stack is about 1.75 times as tall as it is wide
        const tall = (15 * size.height) / Math.max(open.bottom - open.top, 120)
        d += (Math.max((8.6 * size.height) / (0.56 * size.width), tall) - d) * roll
      }
      look.set(f.targetX, f.targetY, f.targetZ)
      if (blend.current < 1 && from.current && !rt.snap) {
        blend.current = Math.min(1, blend.current + dt / 1.3)
        const k = ease(blend.current)
        const o = from.current
        az = o.az + wrap(az - o.az) * k
        el = o.el + (el - o.el) * k
        d = o.d + (d - o.d) * k
        look.lerpVectors(o.t, look, k)
      }
      camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d).add(look)
      camera.lookAt(look)
      if (roll > 0) camera.rotateZ((roll * Math.PI) / 2)
    }

    const phone = isPhone()
    const sx = phone ? -0.155 * roll : free ? 0 : f.shift
    const sy = phone ? 0.5 - (open.top + open.bottom) / 2 / size.height : free ? 0.03 : 0
    const x = glide(shift.current[0], sx, 7, dt)
    const y = glide(shift.current[1], sy, 7, dt)
    camera.setViewOffset(size.width, size.height, -x * size.width, y * size.height, size.width, size.height)
  })

  return free ? (
    <OrbitControls ref={controls} makeDefault enablePan={false} enableZoom={mode === 'explore'} enableDamping dampingFactor={0.07}
      minDistance={4 * wide} maxDistance={30 * wide} rotateSpeed={0.75} />
  ) : null
}
