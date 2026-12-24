import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { BEZELS, DIALS, damp, isFree, rt, useStore } from '../store.js'
import { tick } from '../lib/tick.js'
import { insert, watchMaterials, water } from './materials.js'
import { poseBracelet } from './bracelet.js'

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

export function Watch({ root }) {
  const bezelId = useStore((s) => s.bezel)
  const dialId = useStore((s) => s.dial)
  const proxy = useRef()
  const drag = useRef(null)
  const springs = useRef({})
  const bezel = useRef({ angle: 0, v: 0, clicks: 0 })
  const camera = useThree((s) => s.camera)
  const get = useThree((s) => s.get)
  const rotor = useRef({ angle: 0.5, v: 0, az: null })
  const target = useMemo(() => ({ a: new THREE.Color(), b: new THREE.Color(), dial: new THREE.Color(), metal: 0.5 }), [])
  const mats = useMemo(() => {
    const m = watchMaterials()
    // phones draw without the glow pass, which leaves edge-on reflections in the glass too bright
    if (matchMedia('(pointer: coarse)').matches) for (const n of ['Crystal_Mineral', 'Sapphire_Back']) m[n].opacity = 0.45
    return m
  }, [])

  const nodes = useMemo(() => {
    const map = {}
    root.traverse((o) => {
      if (!o.isMesh) return void (map[o.name] = o)
      const name = o.material.name
      if (mats[name]) o.material = mats[name]
      const glass = name === 'Crystal_Mineral' || name === 'Sapphire_Back' || name === 'Date_Lens'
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
    const dt = Math.min(delta, 1 / 20)
    const s = useStore.getState()
    const free = isFree(s)

    // layers ride on slightly underdamped springs, so they settle rather than stop
    const want = free ? s.explode : f.explode
    for (const [name, [travel, a, b]] of Object.entries(LAYERS)) {
      const sp = (springs.current[name] ??= { x: 0, v: 0 })
      const goal = travel * smooth(a, b, want)
      if (rt.snap) sp.x = goal
      else
        for (let i = 0; i < 4; i++) {
          sp.v += (95 * (goal - sp.x) - 15 * sp.v) * (dt / 4)
          sp.x += sp.v * (dt / 4)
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
      for (let i = 0; i < 4; i++) {
        bz.v += (2600 * (turn - bz.angle) - 62 * bz.v) * (dt / 4)
        bz.angle += bz.v * (dt / 4)
      }
    nodes.Bezel_Assembly.rotation.z = bz.angle
    if (proxy.current) proxy.current.position.z = nodes.Bezel_Assembly.position.z * 0.1 + 0.4

    // hands follow the system clock
    const now = new Date()
    const exact = now.getSeconds() + now.getMilliseconds() / 1000
    const sec = Math.floor(exact * BEATS) / BEATS // the hand advances eight times a second
    const min = now.getMinutes() + sec / 60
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
      for (let i = 0; i < 3; i++) {
        ro.v += (-3.2 * Math.sin(ro.angle) - 0.55 * ro.v) * (dt / 3)
        ro.angle += ro.v * (dt / 3)
      }
    }
    spin('Rotor', ro.angle)

    // crown unscrews: two turns out along its own axis
    const crown = nodes.Crown
    if (crown) {
      const k = (rt.crown = damp(rt.crown ?? 0, free ? (s.crownOut ? 1 : 0) : f.crown, 7, dt))
      crown.quaternion.copy(crown.userData.rest.q).multiply(tmp.q.setFromAxisAngle(tmp.z, -k * Math.PI * 4))
      crown.position.copy(crown.userData.rest.p).add(tmp.v.set(0, 0, 1).applyQuaternion(crown.userData.rest.q).multiplyScalar(k * 2.4))
    }

    const curl = damp(rt.curl ?? f.curl, f.curl, 6, dt)
    // phones: the exploded view stands upright, so the strap comes off for it. It is seated again while the
    // layers are still open, well before the next chapter.
    const off = rt.strap
    if (rt.curl === undefined || Math.abs(curl - rt.curl) > 1e-5 || off !== rt.wasOff) poseBracelet(nodes, curl, off)
    rt.curl = curl
    rt.wasOff = off
    nodes.Bracelet_Assembly.visible = off < 1
    // the caliber is fully covered from the front, so skip drawing it there
    nodes.Movement_Assembly.visible = !rt.warm || rt.explode > 0.005 || camera.position.z < 1

    const k = rt.snap ? 1 : 1 - Math.exp(-6 * dt)
    mats.Bezel_Insert.color.lerp(target.a, k)
    insert.uSecond.value.lerp(target.b, k)
    mats.Dial_Obsidian.color.lerp(target.dial, k)
    mats.Dial_Obsidian.metalness += (target.metal - mats.Dial_Obsidian.metalness) * k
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

  return (
    <group>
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
