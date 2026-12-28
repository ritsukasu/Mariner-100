import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { BEZELS, DIALS, damp, isFree, rt, useStore } from '../store.js'
import { tick } from '../lib/tick.js'
import { insert, watchMaterials, water } from './materials.js'
import { poseBracelet } from './bracelet.js'
import { crown as setting, setCrown, shownDate, shownSeconds, shownTime, turnCrown } from './crown.js'

// Exploded view: travel in mm along Z, and the slice of the slider in which each layer moves.
const LAYERS = {
  Crystal_Assembly: [36, 0, 0.62],
  Bezel_Assembly: [26, 0.08, 0.7],
  Hands_Assembly: [18, 0.16, 0.78],
  Dial_Assembly: [10, 0.24, 0.86],
  Movement_Assembly: [0, 0.3, 0.9],
  Case_Assembly: [-10, 0.3, 0.92],
  Bracelet_Assembly: [-10, 0.3, 0.92],
  Caseback_Assembly: [-27, 0, 0.7],
}
const smooth = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}
const STEP = Math.PI / 60 // three degrees
// Turning parts. Wheels mesh, so each ratio is the tooth count of its neighbour over its own.
const WHEELS = { Gear_1: -20 / 44, Gear_2: 20 / 32, Gear_3: -20 / 26, Gear_4: 1 }
const TURNING = [...Object.keys(WHEELS), 'Escape_Wheel', 'Pallet_Fork', 'Balance', 'Hairspring', 'Rotor']
const BEATS = 8 // 28,800 vibrations per hour

const FRONT = ['Crystal_Assembly', 'Hands_Assembly', 'Dial_Assembly']
const GRAIN = ['Steel_Brushed', 'Steel_Radial', 'Rotor_Steel']
const RIDGE = Math.PI / 24 // the crown has 48
const SLACK = 7 // pixels a drag must come back before the crown turns the other way: a finger is never quite still
const STOP = 34 // pixels of drag between two crown positions

export function Watch({ root, text }) {
  const bezelId = useStore((s) => s.bezel)
  const dialId = useStore((s) => s.dial)
  const proxy = useRef()
  const drag = useRef(null)
  const knob = useRef()
  const pulling = useRef(null)
  const wheel = useRef({ shown: 0, next: 0, t: 1, made: {} })
  const springs = useRef({})
  const bezel = useRef({ angle: 0, v: 0, clicks: 0 })
  const camera = useThree((s) => s.camera)
  const get = useThree((s) => s.get)
  const rotor = useRef({ angle: 0.5, v: 0, az: null })
  const target = useMemo(() => ({ a: new THREE.Color(), b: new THREE.Color(), dial: new THREE.Color(), metal: 0.5 }), [])
  const mats = useMemo(() => {
    const m = watchMaterials()
    return m
  }, [])

  const nodes = useMemo(() => {
    const map = {}
    root.traverse((o) => {
      if (!o.isMesh) return void (map[o.name] = o)
      const name = o.material.name
      if (mats[name]) o.material = mats[name]
      const glass = name === 'Crystal_Mineral' || name === 'Sapphire_Back' || name === 'Date_Lens'
      // Brushed steel needs a grain direction. Worked out per facet it draws a spoke at every edge of a ring,
      // so give it smooth ones that are shared between neighbours.
      if (GRAIN.includes(name) && o.geometry.index && o.geometry.attributes.uv && !o.geometry.attributes.tangent) o.geometry.computeTangents()
      const flat = name.startsWith('Print') || name === 'Engraving'
      o.castShadow = !glass && !flat
      o.receiveShadow = !glass
    })
    for (const n of TURNING) if (map[n]) map[n].userData.rest = map[n].quaternion.clone()
    if (map.Crown) map.Crown.userData.rest = { q: map.Crown.quaternion.clone(), p: map.Crown.position.clone() }
    return map
  }, [root, mats])

  useEffect(() => {
    rt.nodes = nodes
    return () => void (rt.nodes = null)
  }, [nodes])

  // a swipe that starts on the bezel or crown turns it and must not scroll the page
  const canvas = useThree((s) => s.gl.domElement)
  useEffect(() => {
    const hold = (e) => rt.dragging && e.cancelable && e.preventDefault()
    canvas.addEventListener('touchmove', hold, { passive: false })
    return () => canvas.removeEventListener('touchmove', hold)
  }, [canvas])

  useEffect(() => {
    const b = BEZELS[bezelId]
    target.a.set(b.color)
    target.b.set(b.second ?? b.color)
    target.dial.set(DIALS[dialId].color)
    target.metal = DIALS[dialId].metal
  }, [bezelId, dialId, target])

  const tmp = useMemo(() => ({ q: new THREE.Quaternion(), z: new THREE.Vector3(0, 0, 1), v: new THREE.Vector3() }), [])

  useFrame(({ clock }, delta) => {
    const f = rt.frame
    if (!f) return
    // slow devices take longer steps, not slower motion; the springs split them up to stay stable
    const dt = Math.min(delta, 0.12)
    const n = Math.max(4, Math.ceil(dt / 0.005))
    const s = useStore.getState()
    const free = isFree(s)

    // layers ride on slightly underdamped springs, so they settle rather than stop
    const want = free ? s.explode : f.explode
    for (const [name, [travel, a, b]] of Object.entries(LAYERS)) {
      const sp = (springs.current[name] ??= { x: 0, v: 0 })
      const goal = travel * smooth(a, b, want)
      if (rt.snap) sp.x = goal
      else
        for (let i = 0; i < n; i++) {
          sp.v += (95 * (goal - sp.x) - 15 * sp.v) * (dt / n)
          sp.x += sp.v * (dt / n)
        }
      nodes[name].position.z = sp.x
    }
    rt.explode = springs.current.Crystal_Assembly.x / LAYERS.Crystal_Assembly[0]
    if (nodes.Gasket) nodes.Gasket.position.z = 9 * smooth(0.2, 0.8, Math.min(rt.explode, 1))

    // bezel: whole clicks only, each one a stiff snap
    const clicks = Math.round(f.clicks) * (s.mode === 'story' ? 1 : 0) + s.clicks
    const bz = bezel.current
    if (clicks !== bz.clicks) {
      if (bz.primed && Math.abs(clicks - bz.clicks) < 30) tick()
      bz.clicks = clicks
    }
    bz.primed = true
    const turn = clicks * STEP
    if (rt.snap || Math.abs(turn - bz.angle) > 2) bz.angle = turn
    else
      for (let i = 0; i < n; i++) {
        bz.v += (2600 * (turn - bz.angle) - 62 * bz.v) * (dt / n)
        bz.angle += bz.v * (dt / n)
      }
    nodes.Bezel_Assembly.rotation.z = bz.angle
    if (proxy.current) proxy.current.position.z = nodes.Bezel_Assembly.position.z * 0.1 + 0.4

    // hands follow the system clock until the crown sets them to something else
    if (!free && s.crown) setCrown(0)
    const now = new Date(shownTime())
    const exact = shownSeconds()
    const sec = Math.floor(exact * BEATS) / BEATS // the hand advances eight times a second
    const min = now.getMinutes() + (now.getSeconds() + now.getMilliseconds() / 1000) / 60
    const hour = (now.getHours() % 12) + min / 60
    nodes.Hand_Second.rotation.z = (-sec / 60) * Math.PI * 2
    nodes.Hand_Minute.rotation.z = (-min / 60) * Math.PI * 2
    nodes.Hand_Hour.rotation.z = (-hour / 12) * Math.PI * 2
    const spin = (name, angle) => {
      const n = nodes[name]
      if (n) n.quaternion.copy(n.userData.rest).multiply(tmp.q.setFromAxisAngle(tmp.z, angle))
    }
    // The train is geared up threefold, so the wheels can be seen to turn.
    const beat = Math.floor(exact * BEATS)
    const within = exact * BEATS - beat
    const drive = (sec / 60) * Math.PI * 2 * 3
    for (const [name, ratio] of Object.entries(WHEELS)) spin(name, drive * ratio)
    const kick = Math.min(within / 0.22, 1) // the escapement snaps, then waits for the next beat
    spin('Escape_Wheel', ((beat + kick) * Math.PI) / 15)
    spin('Pallet_Fork', (beat % 2 ? 1 : -1) * 0.17 * (2 * kick - 1))
    const swing = Math.sin(exact * BEATS * Math.PI) // four full swings a second
    spin('Balance', swing * 1.9)
    spin('Hairspring', -swing * 0.95)
    if (nodes.Hairspring) nodes.Hairspring.scale.setScalar(1 + swing * 0.05)

    // rotor: a damped pendulum that is pushed along by the camera's own movement
    const ro = rotor.current
    const az = Math.atan2(camera.position.x, camera.position.z)
    const push = ro.az === null ? 0 : Math.atan2(Math.sin(az - ro.az), Math.cos(az - ro.az))
    ro.az = az
    if (rt.rotor !== undefined) ro.angle = rt.rotor
    else {
      ro.v += THREE.MathUtils.clamp(push, -0.12, 0.12) * 2.6
      for (let i = 0; i < n; i++) {
        ro.v += (-3.2 * Math.sin(ro.angle) - 0.55 * ro.v) * (dt / n)
        ro.angle += ro.v * (dt / n)
      }
    }
    spin('Rotor', ro.angle)

    // crown unscrews: two turns out along its own axis
    const crown = nodes.Crown
    if (crown) {
      const c = crown.userData
      const stop = setting.pull ?? s.crown
      rt.crown = damp(rt.crown ?? 0, free ? stop * 1.3 : f.crown * 2.4, setting.pull === null ? 11 : 30, dt)
      c.thread = damp(c.thread ?? 0, free ? Math.min(stop, 1) : f.crown, 9, dt)
      // Under half a ridge per frame, or the ridges seem to run backwards. All 48 are alike, so whole
      // ridges of backlog can be dropped without being seen.
      const behind = setting.turn - (c.turn ??= 0)
      if (Math.abs(behind) > RIDGE * 2) c.turn += Math.trunc(behind / RIDGE - Math.sign(behind)) * RIDGE
      c.turn += THREE.MathUtils.clamp(setting.turn - c.turn, -RIDGE * 0.4, RIDGE * 0.4)
      // it unscrews counterclockwise, seen from its end; setting turns it the way the finger moves
      crown.quaternion.copy(c.rest.q).multiply(tmp.q.setFromAxisAngle(tmp.z, c.thread * Math.PI * 4 - c.turn))
      crown.position.copy(c.rest.p).add(tmp.v.set(0, 0, 1).applyQuaternion(c.rest.q).multiplyScalar(rt.crown))
      knob.current?.position.set((crown.position.x + 2) * 0.1, 0, (crown.position.z + nodes.Case_Assembly.position.z) * 0.1)
    }

    // date wheel: the numerals roll the same way as the near side of the crown
    const w = wheel.current
    const date = shownDate()
    if (nodes.Date_Numeral && (w.shown !== date || w.t < 1)) {
      if (w.shown === 0) w.shown = w.next = date
      else if (w.t >= 1 && w.next !== date) (w.next = date), (w.t = 0), (w.dir = ((date - w.shown + 46) % 31) - 15 > 0 ? -1 : 1)
      w.t = Math.min(1, w.t + dt / 0.13)
      if (w.t >= 0.5) w.shown = w.next
      const half = w.t < 0.5 ? w.t * 2 : 2 - w.t * 2
      const flat = Math.max(1 - half, 0.02)
      const n = nodes.Date_Numeral
      // the packed model keeps its numeral in a compressed scale; the ones made here are full size
      n.children[0].scale.setScalar(1)
      n.children[0].position.set(0, 0, 0)
      n.children[0].geometry = w.made[w.shown] ??= text(String(w.shown), w.shown > 9 ? 2.3 : 2.645).build()
      n.scale.y = flat
      n.position.y = (w.t < 0.5 ? 1 : -1) * (w.dir ?? 1) * half * 1.05
      if (w.t >= 1) (n.scale.y = 1), (n.position.y = 0)
    }
    // the readout next to the crown buttons
    if (s.crown) {
      const read = s.crown === 1 ? String(date) : `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      for (const e of document.querySelectorAll('[data-reading]')) if (e.textContent !== read) e.textContent = read
    }

    const curl = damp(rt.curl ?? f.curl, f.curl, 6, dt)
    // phones: the exploded view stands upright, so the strap comes off for it. It is seated again while the
    // layers are still open, well before the next chapter.
    const off = rt.strap
    if (rt.curl === undefined || Math.abs(curl - rt.curl) > 1e-5 || off !== rt.wasOff) poseBracelet(nodes, curl, off)
    rt.curl = curl
    rt.wasOff = off
    nodes.Bracelet_Assembly.visible = off < 1
    // While the watch is closed the case hides one side of it, so draw only the parts that face the camera.
    const open = !rt.warm || rt.explode > 0.005
    nodes.Movement_Assembly.visible = rt.inside = open || camera.position.z < 1
    for (const name of FRONT) nodes[name].visible = open || camera.position.z > -1.5

    const k = rt.snap ? 1 : 1 - Math.exp(-6 * dt)
    mats.Bezel_Insert.color.lerp(target.a, k)
    insert.uSecond.value.lerp(target.b, k)
    mats.Dial_Obsidian.color.lerp(target.dial, k)
    mats.Dial_Obsidian.metalness += (target.metal - mats.Dial_Obsidian.metalness) * k
    // Seen edge-on, the flat crystal mirrors the studio and hides the dial, so thin the reflection out as it tilts.
    const facing = Math.abs(camera.position.z) / camera.position.length()
    mats.Crystal_Mineral.opacity = mats.Sapphire_Back.opacity = 0.1 + 0.2 * smooth(0.6, 0.98, facing)
    mats.Lume_SuperLumiNova.emissiveIntensity = rt.lume * 0.82
    water.uTime.value = clock.elapsedTime
    water.uDeep.value = rt.deep
  })

  // drag the ring to turn it; the ratchet only lets it go counterclockwise
  const angleAt = (e) => {
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -proxy.current.position.z)
    const p = e.ray.intersectPlane(plane, new THREE.Vector3())
    return p ? Math.atan2(p.y, p.x) : null
  }
  const down = (e) => {
    if (!isFree(useStore.getState()) || camera.position.z < 0.5) return
    e.stopPropagation()
    e.target.setPointerCapture(e.pointerId)
    drag.current = { last: angleAt(e), acc: 0 }
    rt.dragging = true
    // switch orbiting off now, not next frame, so the camera never slips during a bezel drag
    if (get().controls) get().controls.enabled = false
  }
  const move = (e) => {
    if (!drag.current) return
    const a = angleAt(e)
    if (a === null) return
    let d = a - drag.current.last
    d = Math.atan2(Math.sin(d), Math.cos(d))
    drag.current.last = a
    drag.current.acc = Math.max(drag.current.acc + d, -STEP)
    const n = Math.floor(drag.current.acc / STEP)
    if (n > 0) {
      drag.current.acc -= n * STEP
      useStore.setState((s) => ({ clicks: s.clicks + n }))
    }
  }
  const up = () => {
    drag.current = null
    rt.dragging = false
  }

  // crown: along its axis it pulls out and pushes in, across the axis it turns
  const grab = (e) => {
    if (!isFree(useStore.getState())) return
    e.stopPropagation()
    e.target.setPointerCapture(e.pointerId)
    const at = knob.current.position
    const { width, height } = get().size
    const px = (x, y) => {
      const v = new THREE.Vector3(at.x + x, at.y + y, at.z).project(camera)
      return [(v.x * width) / 2, (-v.y * height) / 2]
    }
    const [x0, y0] = px(0, 0)
    const [x1, y1] = px(0.3, 0)
    const [x2, y2] = px(0, 0.29)
    const len = Math.hypot(x1 - x0, y1 - y0)
    const axis = len > 4 ? [(x1 - x0) / len, (y1 - y0) / len] : [1, 0]
    const span = Math.hypot(x2 - x0, y2 - y0) // the crown's radius on screen
    pulling.current = { x: e.clientX, y: e.clientY, axis, r: THREE.MathUtils.clamp(span, 18, 44), from: useStore.getState().crown, way: null, last: 0, dir: 0, time: e.timeStamp, gear: 0 }
    rt.dragging = true
    if (get().controls) get().controls.enabled = false
  }
  const work = (e) => {
    const p = pulling.current
    if (!p) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    const along = dx * p.axis[0] + dy * p.axis[1]
    const across = dx * p.axis[1] - dy * p.axis[0]
    if (!p.way) {
      if (Math.hypot(dx, dy) < 7) return
      // a crown that is screwed in can only be pulled
      p.way = Math.abs(along) > Math.abs(across) ? 'pull' : 'turn'
      p.last = across
      p.dir = Math.sign(across)
    }
    if (p.way === 'pull') {
      setting.pull = THREE.MathUtils.clamp(p.from + along / STOP, 0, 2)
      setCrown(Math.round(setting.pull))
    } else {
      let moved = across - p.last
      if (p.dir && moved * p.dir < 0) {
        if (Math.abs(moved) < SLACK) return
        moved += p.dir * SLACK
      }
      if (!moved) return
      p.dir = Math.sign(moved)
      p.last = across
      // slow drags set single minutes, quick ones cover hours
      const speed = Math.abs(moved) / Math.max(e.timeStamp - p.time, 4)
      p.time = e.timeStamp
      p.gear += (THREE.MathUtils.clamp(0.3 + speed * 1.7, 0.3, 2) - p.gear) * 0.3
      turnCrown(moved / p.r, ((p.gear * p.r) / 60) * Math.PI * 2)
    }
  }
  const letGo = (e) => {
    const p = pulling.current
    if (!p) return
    // a plain tap moves it to the next position
    if (!p.way && e.type === 'pointerup') setCrown((p.from + 1) % 3)
    pulling.current = setting.pull = null
    rt.dragging = false
  }

  return (
    <group>
      <mesh ref={knob} rotation-z={Math.PI / 2} onPointerDown={grab} onPointerMove={work} onPointerUp={letGo} onPointerCancel={letGo}
        onPointerOver={() => isFree(useStore.getState()) && (document.body.style.cursor = 'grab')}
        onPointerOut={() => (document.body.style.cursor = '')}>
        <cylinderGeometry args={[0.46, 0.46, 0.62, 16]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      <primitive object={root} dispose={null} />
      <mesh ref={proxy} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onPointerOver={() => isFree(useStore.getState()) && (document.body.style.cursor = 'grab')}
        onPointerOut={() => (document.body.style.cursor = '')}>
        <torusGeometry args={[1.93, 0.24, 8, 48]} />
        <meshBasicMaterial visible={false} />
      </mesh>
    </group>
  )
}
