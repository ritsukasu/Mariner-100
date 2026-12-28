// Fallback model: the same watch as the Blender script, built in the browser when the .glb is missing.
// It returns the same node names and material names, so the rest of the app cannot tell them apart.
import * as THREE from 'three'
import { Geo, TAU, bend, cap, ccw, circle, gear, inset, loft, lumePad, polarGrid, prism, radialBar, ribbon, roundRect, soften, spline, stroke, text, wall } from './kernel.js'
import { ROWS, linkPose } from './bracelet.js'

const POL = 'Steel_Polished'
const BRU = 'Steel_Brushed'
const LUME = 'Lume_SuperLumiNova'
const WHITE = 'Print_White'
const BLACK = 'Print_Black'
const INK = 'Engraving'
const NICKEL = 'Movement_Nickel'
const BRASS = 'Movement_Brass'
const RUBY = 'Jewel_Ruby'
const BLUED = 'Screw_Blued'
const CROWN_ANGLE = 0 // 3 o'clock
const rad = (d) => (d * Math.PI) / 180

class Kit {
  root = new THREE.Group()
  nodes = {}
  parts = new Map()
  mats = {}
  constructor() {
    this.root.name = 'Watch_Root'
    this.root.scale.setScalar(0.1)
  }
  node(name, parent, matrix) {
    const o = new THREE.Group()
    o.name = name
    if (matrix) matrix.decompose(o.position, o.quaternion, o.scale)
    ;(parent ? this.nodes[parent] : this.root).add(o)
    this.nodes[name] = o
    return name
  }
  add(node, mat, geo) {
    const key = `${node}__${mat}`
    if (!this.parts.has(key)) this.parts.set(key, { node, mat, geo: new Geo() })
    this.parts.get(key).geo.add(geo)
  }
  mesh(name, geometry, mat, node) {
    this.mats[mat] ??= Object.assign(new THREE.MeshStandardMaterial(), { name: mat })
    const m = new THREE.Mesh(geometry, this.mats[mat])
    m.name = name
    this.nodes[node].add(m)
  }
  finish() {
    for (const [key, { node, mat, geo }] of this.parts) this.mesh(key, geo.build(), mat, node)
    return this.root
  }
}

const CASE_R = 21.9

function crystal(w) {
  const a = w.node('Crystal_Assembly')
  const m = 'Crystal_Mineral'
  w.add(a, m, loft([[0, 3.1], [16.5, 3.1]], 128, 'planar'))
  w.add(a, m, loft([[16.5, 3.1], [16.5, 4.5]], 128))
  w.add(a, m, loft([[16.5, 4.5], [16.1, 4.9]], 128))
  w.add(a, m, loft([[16.1, 4.9], [0, 4.9]], 128, 'planar'))
}

const bezelEdge = (t) => 21.4 - 0.4 * Math.max(0.5 + 0.5 * Math.cos(120 * t), 0) ** 0.7

function bezel(w) {
  const a = w.node('Bezel_Assembly')
  const n = 1440
  const e = bezelEdge
  const under = (t) => e(t) - 0.7
  w.add(a, BRU, loft([[16.6, 2.2], [under, 2.2]], n))
  w.add(a, POL, loft([[under, 2.2], [e, 2.8]], n))
  w.add(a, BRU, loft([[e, 2.8], [e, 4]], n))
  w.add(a, POL, loft([[e, 4], [20.35, 4.9]], n))
  w.add(a, POL, loft([[20.35, 4.9], [19.95, 4.9]], 256))
  w.add(a, POL, loft([[19.95, 4.9], [19.95, 4.5]], 256))
  w.add(a, POL, loft([[17.05, 4.9], [16.95, 5.02], [16.7, 5.02], [16.6, 4.9], [16.6, 2.2]], 256))
  w.add(a, 'Bezel_Insert', loft([[19.95, 4.6], [17.05, 4.95]], 256))

  const top = (lift) => (r) => 4.95 - (r - 17.05) * 0.1207 + lift
  const ink = top(0.02)
  const minute = TAU / 60
  for (let m = 1; m < 15; m++) if (m % 5) w.add(a, WHITE, radialBar(18.5, 19.5, 0.2, m, ink))
  for (let m = 5; m < 60; m += 5) {
    if (m % 15 === 0) w.add(a, WHITE, bend(text(String(m), 2.35), 18.5, m * minute, ink))
    else w.add(a, WHITE, radialBar(17.55, 19.5, 0.62, m, ink))
  }
  const tri = (k) => [[0, 17.32 - 0.45 * k], [1.62 + 0.52 * k, 19.62 + 0.22 * k], [-1.62 - 0.52 * k, 19.62 + 0.22 * k]]
  const lower = (g) => g.map((x, y, z) => [x, y, z - (y - 18.5) * 0.1207])
  w.add(a, POL, lower(prism(tri(0), 4.6, 4.93, { bevel: 0.1, holes: [tri(-0.62)], smooth: false })))
  w.add(a, WHITE, lower(lumePad(tri(-0.64), 4.6, 4.89, 0.04, 0.3)))
}

function dial(w) {
  const a = w.node('Dial_Assembly')
  w.add(a, 'Dial_Obsidian', loft([[15.55, 0.85], [0, 0.85]], 144))
  w.add(a, NICKEL, loft([[0, 0.35], [15.55, 0.35]], 96))
  w.add(a, NICKEL, loft([[15.55, 0.35], [15.55, 0.85]], 96))
  w.add(a, 'Dial_Obsidian', loft([[16.45, 3], [15.5, 0.85]], 192))
  w.add(a, 'Dial_Obsidian', loft([[15.5, 0.35], [16.45, 3]], 192))
  const slope = (r) => 0.85 + (r - 15.5) * 2.263 + 0.03
  for (let m = 0; m < 60; m++) {
    const five = m % 5 === 0
    w.add(a, WHITE, radialBar(five ? 15.62 : 15.85, 16.35, five ? 0.34 : 0.14, m, slope))
  }
  const marker = (outline, hour = 0) => {
    const turn = (-TAU * hour) / 12
    w.add(a, POL, prism(outline, 0.7, 1.4, { bevel: 0.14, smooth: false }).rot(turn))
    w.add(a, LUME, lumePad(inset(outline, 0.26), 1.25, 1.46).rot(turn))
  }
  const wedge = (w0, w1, y0, y1) => [[-w0, y0], [w0, y0], [w1, y1], [-w1, y1]]
  for (const h of [1, 2, 4, 5, 7, 8, 10, 11]) marker(wedge(0.72, 1.2, 10.9, 14.5), h)
  for (const h of [6, 9]) marker(wedge(1, 1, 9.6, 14.5), h)
  marker([[0, 8.7], [2.6, 14.4], [-2.6, 14.4]])

  // date window: matte wheel, dark steel collar, bevelled lens under the path of the hands
  const x = 12
  const place = (poly) => poly.map(([px, py]) => [px + x, py])
  const collarEdge = new Geo()
  w.add(a, 'Steel_Dark', prism(place(roundRect(4.7, 3.7, 0.78, 8)), 0.7, 1.46, { bevel: 0.2, holes: [place(roundRect(3.9, 2.9, 0.5, 8))], edges: collarEdge }))
  w.add(a, POL, collarEdge)
  w.add(a, 'Date_Wheel', cap([place(roundRect(4.1, 3.1, 0.5, 8))], 0.93))
  w.node('Date_Numeral', a, new THREE.Matrix4().makeTranslation(x, 0, 0.96))
  w.add('Date_Numeral', BLACK, text('5', 2.3 * 1.15))
  const pane = roundRect(3.86, 2.86, 0.48, 8)
  const lens = 'Date_Lens'
  w.add(a, lens, cap([place(pane)], 1.2, false))
  w.add(a, lens, wall(place(pane), 1.2, place(pane), 1.36))
  w.add(a, lens, wall(place(pane), 1.36, place(inset(pane, 0.16)), 1.48, false))
  const shoulder = inset(pane, 0.16)
  const dome = [0, 1, 2, 3, 4].map((i) => [shoulder.map(([px, py]) => [px * (1 - 0.2 * i), py * (1 - 0.2 * i)]), 1.48 + 0.12 * (1 - (1 - i / 4) ** 2)])
  for (let i = 0; i < 4; i++) w.add(a, lens, wall(place(dome[i][0]), dome[i][1], place(dome[i + 1][0]), dome[i + 1][1]))
  w.add(a, lens, cap([place(dome[4][0])], dome[4][1]))

  w.add(a, WHITE, text('MARINER', 1.6, 0.88, 1.22).move(0, 5.6))
  w.add(a, WHITE, text('WR 200M', 1, 0.88, 1.1).move(0, -6.6))
}

function hands(w) {
  const a = w.node('Hands_Assembly')
  const at = (z) => new THREE.Matrix4().makeTranslation(0, 0, z)
  const obelisk = (name, z, half, shoulder, neck, tip) => {
    w.node(name, a, at(z))
    const right = [[0.5, -2.6], [0.58, shoulder - 0.7], [half, shoulder], [half, neck], [0, tip]]
    const outline = [...right, ...right.slice(0, -1).reverse().map(([x, y]) => [-x, y])]
    const k = half - 0.34
    const fill = [[k, shoulder + 0.5], [k, neck - 0.1], [0, tip - 0.85], [-k, neck - 0.1], [-k, shoulder + 0.5]]
    w.add(name, BRU, prism(outline, 0, 0.36, { bevel: 0.1, smooth: false }))
    w.add(name, LUME, lumePad(fill, 0.3, 0.41, 0.03, 0.26))
    w.add(name, POL, prism(circle(1.35), -0.05, 0.42, { bevel: 0.1 }))
  }
  obelisk('Hand_Hour', 1.62, 1.6, 3.4, 7.4, 9.6)
  obelisk('Hand_Minute', 2.12, 1.2, 3.9, 12.5, 14.5)

  const s = w.node('Hand_Second', a, at(2.62))
  const tail = (h, y0, y1) => [[-h, y0], [h, y0], [h, y1], [-h, y1]]
  w.add(s, BRU, prism([[0.17, -3.2], [0.11, 11.6], [-0.11, 11.6], [-0.17, -3.2]], 0, 0.16, { smooth: false }))
  w.add(s, 'Accent_Crimson', prism([[0.11, 11.6], [0.08, 14.9], [-0.08, 14.9], [-0.11, 11.6]], 0, 0.16, { smooth: false }))
  w.add(s, BRU, prism(tail(0.55, -6.2, -3), 0, 0.18, { bevel: 0.04, smooth: false }))
  w.add(s, LUME, lumePad(tail(0.3, -5.9, -3.3), 0.1, 0.21, 0.02, 0.12))
  w.add(s, POL, loft([[0.85, -0.05], [0.85, 0.22]], 40))
  w.add(s, POL, loft([[0.85, 0.22], [0.6, 0.34], [0, 0.38]], 40))
}

function movement(w) {
  const a = w.node('Movement_Assembly')
  w.add(a, NICKEL, loft([[15.2, -1], [15.2, -0.25], [15.05, -0.1]], 160))
  w.add(a, NICKEL, loft([[15.05, -0.1], [0, -0.1]], 160))
  w.add(a, 'Movement_Perlage', loft([[0, -1], [15.2, -1]], 160, 'planar'))
  w.add(a, WHITE, prism(circle(14.2, 124), -0.1, 0.12, { holes: [circle(9.6, 96)] }))
  for (let day = 1; day <= 31; day++)
    w.add(a, BLACK, bend(text(String(day), 1.35), 11.9, Math.PI + (TAU * (day - 1)) / 31, () => 0.14, false))
  const spokes = Array.from({ length: 6 }, (_, i) => circle(1.6, 24, 4.6 * Math.cos((TAU * i) / 6), 4.6 * Math.sin((TAU * i) / 6)))
  w.add(a, BRASS, prism(gear(62, 8.6), -0.1, 0.1, { holes: spokes, smooth: false }))
  w.add(a, POL, loft([[1.1, 0], [1.1, 1.3], [0.9, 1.5], [0, 1.5]], 32))

  // Laid out as seen through the display back (X right, Y up), then flipped.
  const M4 = () => new THREE.Matrix4()
  const back = (mat, geo) => w.add(a, mat, geo.flip())
  const turning = (name, x, y, z, angle = 0) =>
    w.node(name, a, M4().makeRotationY(Math.PI).multiply(M4().makeTranslation(x, y, z)).multiply(M4().makeRotationZ(angle)))
  const jewel = (x, y, z, r = 0.72) => {
    back(BRASS, prism(circle(r, 32, x, y), z - 0.05, z + 0.1, { bevel: 0.06, holes: [circle(r * 0.62, 24, x, y)] }))
    back(RUBY, loft([[r * 0.62, z - 0.05], [r * 0.62, z + 0.07], [r * 0.34, z + 0.02], [0, z]], 24).move(x, y))
  }
  const screw = (x, y, z, r = 0.6, mat = BLUED) => {
    back(POL, loft([[r + 0.16, z + 0.01], [r + 0.02, z - 0.1]], 32).move(x, y))
    back(mat, new Geo().add(loft([[r, z - 0.2], [r, z + 0.1], [r - 0.1, z + 0.19]], 32)).add(loft([[r - 0.1, z + 0.19], [0, z + 0.19]], 32)).move(x, y))
    back(INK, prism(roundRect(r * 1.7, 0.16, 0.05, 2), z + 0.19, z + 0.2).rot(x * 1.7 + y).move(x, y))
  }
  const polar = (r, t) => [r * Math.cos(t), r * Math.sin(t)]
  const arc = (r, d0, d1, n = 14, cx = 0, cy = 0) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const [x, y] = polar(r, rad(d0 + ((d1 - d0) * i) / n))
      return [cx + x, cy + y]
    })
  const cutout = (cx, cy, r0, r1, d0, d1) => [...arc(r1, d0, d1, 14, cx, cy), ...arc(r0, d1, d0, 8, cx, cy)]
  const bridge = (outline, z0, z1, holes = [], bevel = 0.14) => {
    const edges = new Geo()
    back('Movement_Geneva', prism(ccw(outline), z0, z1, { bevel, holes, edges }))
    back(POL, edges)
    for (const hole of holes) back(POL, wall(hole, z1 + 0.004, inset(hole, -0.16), z1 + 0.004))
  }

  // going train under the bridges
  const pitchModule = 0.16
  let phase = 0
  let prev = null
  ;[[4.6, 1.6, 44], [5.66, 7.59, 32], [1.09, 8.4, 26], [-0.47, 5.06, 20]].forEach(([x, y, teeth], i) => {
    if (prev) {
      const toward = Math.atan2(y - prev[1], x - prev[0])
      const mate = (prev[2] * (toward - phase)) / TAU - 0.52
      phase = toward + Math.PI - (TAU * (0.02 - mate)) / teeth
    }
    prev = [x, y, teeth]
    const pitch = (teeth * pitchModule) / 2
    const name = turning(`Gear_${i + 1}`, x, y, 1.05)
    const holes = [0, 1, 2, 3, 4].map((k) => cutout(0, 0, pitch * 0.36, pitch * 0.76, 72 * (k + 0.1), 72 * (k + 0.9)))
    w.add(name, BRASS, prism(gear(teeth, pitch + 0.14, 0.32), 0, 0.24, { holes, smooth: false }).rot(phase))
    w.add(name, BRASS, prism(gear(9, 0.75, 0.22), 0.24, 0.36, { smooth: false }))
  })
  back(BRASS, new Geo().add(prism(gear(56, 4.2, 0.32), 1.05, 1.32, { smooth: false })).add(loft([[3.3, 1.32], [3.2, 1.38], [0, 1.38]], 64)).move(-6.4, -2.6))

  // escapement in the balance well
  const esc = turning('Escape_Wheel', -1.6, 3.3, 1.42)
  const club = Array.from({ length: 15 }, (_, i) => [[0, 1.28], [0.5, 1.28], [0.82, 1.8], [1, 1.72]].map(([f, r]) => polar(r, (TAU * (i + f)) / 15))).flat()
  w.add(esc, POL, prism(club, 0, 0.16, { holes: [0, 1, 2, 3].map((k) => circle(0.3, 16, ...polar(0.78, (TAU * k) / 4))), smooth: false }))
  const fork = turning('Pallet_Fork', -3.3, 5, 1.46, rad(-135))
  w.add(fork, POL, prism(ribbon(spline([[-1.15, 0.75], [-0.7, 1], [0, 0.55], [0.7, 1], [1.15, 0.75]], 5), 0.34), 0, 0.14))
  w.add(fork, POL, prism(ribbon([[0, 0.7], [0, -1.5]], 0.3), 0.01, 0.15))
  for (const s of [-1, 1]) w.add(fork, RUBY, prism(roundRect(0.26, 0.5, 0.05, 2), -0.02, 0.18).move(s * 1.15, 0.98))

  // balance at 11 o'clock
  const [bx, by] = [-4.6, 6.2]
  const bal = turning('Balance', bx, by, 2.42)
  w.add(bal, BRASS, prism(circle(3.45, 96), 0, 0.36, { bevel: 0.07, holes: [circle(2.92, 72)] }))
  for (let k = 0; k < 3; k++) w.add(bal, BRASS, prism(roundRect(3.1, 0.42, 0.1, 2), 0.08, 0.28, { bevel: 0.04 }).move(1.5).rot((TAU * k) / 3))
  for (let k = 0; k < 14; k++)
    w.add(bal, BRASS, loft([[0.2, 0], [0.2, 0.3], [0.12, 0.36], [0, 0.36]], 14).rot(Math.PI / 2, 'Y').move(3.42, 0, 0.18).rot((TAU * (k + 0.5)) / 14))
  w.add(bal, POL, loft([[0.4, -1], [0.4, 0.4], [0, 0.42]], 20))
  const spring = w.node('Hairspring', 'Balance')
  w.add(spring, BLUED, stroke(Array.from({ length: 321 }, (_, i) => polar(0.5 + (2.1 * i) / 320, (TAU * 8 * i) / 320)), 0.08, -0.14))

  // three-quarter plate, then stepped bridges on top of it
  bridge([...arc(14.6, 165, 452, 72), ...arc(4.15, 60, -165, 36, bx, by)], 1.45, 1.95)
  bridge(ribbon(spline([[13.4, 6.2], [9.5, 7.2], [5.66, 7.59], [1.09, 8.4], [0.6, 12.8]], 8), 1.9), 1.95, 2.35)
  bridge(soften([...arc(13.9, 197, 343, 20), [9.6, -1.5], [5.2, -1.7], [2.6, 1.2], [0.4, 4.3], [-2, 4.5], [-3, 2.2], [-5, -0.3], [-9.6, -1.4]], 2), 1.95, 2.4)
  for (const [x, y, teeth] of [[-6.6, -4.4, 40], [-1.84, -5.9, 22]]) {
    const r = (teeth * pitchModule) / 2
    back(POL, prism(gear(teeth, r + 0.14, 0.32), 2.42, 2.66, { bevel: 0.05, smooth: false }).rot(0.1).move(x, y))
    screw(x, y, 2.66, 0.7)
  }
  for (const [x, y] of [[3.4, -4.4], [6.6, -4]]) {
    back(BRASS, prism(gear(24, 1.62, 0.28), 2.42, 2.62, { holes: arc(0.95, 0, 288, 4).map(([p, q]) => circle(0.34, 16, p, q)), smooth: false }).move(x, y))
    jewel(x, y, 2.62, 0.5)
  }
  back(NICKEL, prism(circle(1.7, 40, -11.2, 8.6), 1, 2.95))
  bridge(ribbon(spline([[-11.9, 8], [-9.6, 9.2], [-6.9, 8.6], [bx, by]], 8), 1.75), 2.93, 3.13, [], 0.08)
  jewel(bx, by, 3.12, 0.86)
  back(POL, prism(ribbon(spline([[bx - 0.62, by - 0.1], [bx, by + 0.2], [bx + 0.62, by - 0.1]], 5), 0.13), 3.2, 3.24))
  for (const [x, y, z] of [[4.6, 1.6, 1.95], [5.66, 7.59, 2.35], [1.09, 8.4, 2.35], [-1.45, 3.35, 2.4], [10.7, -0.1, 1.95], [-10.6, 0.3, 1.95], [9.6, -4.9, 2.4], [3.6, -8.4, 2.4], [-2.4, 1, 2.4]]) jewel(x, y, z)
  for (const [x, y, z] of [[8.7, 7.3, 2.35], [0.75, 10.9, 2.35], [10.6, 3.2, 1.95], [3.3, 11.2, 1.95], [-9.6, 2.7, 1.95], [7.9, -2.6, 2.4], [-8.3, 9.1, 3.12]]) screw(x, y, z)
  for (const [x, y, z] of [[8.7, 1.3, 1.95], [-11.2, -1.3, 1.95], [1.7, 3, 2.4], [-4.2, -1.5, 2.4], [0.6, -9.6, 2.4], [11, -3.6, 2.4]]) screw(x, y, z, 0.42, POL)

  // rotor
  const rotor = w.node('Rotor', a, M4().makeRotationY(Math.PI).multiply(M4().makeTranslation(0, 0, 3.28)))
  const rotorPlate = (r0, r1, d0, d1, z0, z1, bevel) => {
    const outline = [...arc(r1, d0, d1, 72), ...arc(r0, d1, d0, 48)]
    const top = inset(outline, bevel)
    w.add(rotor, 'Rotor_Steel', wall(outline, z0, outline, z1 - bevel, false))
    w.add(rotor, POL, wall(outline, z1 - bevel, top, z1, false))
    w.add(rotor, 'Rotor_Steel', polarGrid(r0, r1, d0, d1, z1, { insetBy: bevel, segs: 96, rings: 6, radial: true }))
    w.add(rotor, NICKEL, cap([outline], z0, false))
  }
  rotorPlate(3, 13.6, 181, 359, 0, 0.24, 0.08)
  rotorPlate(9.7, 13.6, 181.5, 358.5, 0.24, 0.56, 0.16)
  rotorPlate(4.2, 8.9, 187, 353, 0.24, 0.36, 0.1)
  w.add(rotor, 'Rotor_Steel', prism(circle(3.3, 64), 0, 0.245, { bevel: 0.05 }))
  w.add(rotor, INK, bend(text('24 JEWELS', 0.8, 0, 1.14), 10.72, Math.PI, () => 0.57, false))
  w.add(rotor, INK, loft([[2.3, 0.27], [0, 0.27]], 48))
  w.add(rotor, POL, prism(circle(2.75, 64), 0.24, 0.52, { bevel: 0.1, holes: [circle(2.12, 56)] }))
  w.add(rotor, POL, prism(circle(1.42, 48), 0.24, 0.5, { bevel: 0.08 }))
  for (let k = 0; k < 12; k++) w.add(rotor, POL, loft([[0.29, 0.3], [0.25, 0.42], [0.14, 0.5], [0, 0.53]], 14).move(...polar(1.77, (TAU * k) / 12)))
  w.add(rotor, BLUED, loft([[1, 0.5], [1, 0.58], [0.88, 0.66]], 32).add(loft([[0.88, 0.66], [0, 0.66]], 32)))
  w.add(rotor, INK, prism(roundRect(1.62, 0.22, 0.06, 2), 0.66, 0.67))
  w.add(a, POL, loft([[0.7, 1], [0.7, 3.3]], 24).flip())
  w.add(a, POL, loft([[0.5, 9], [0.5, 17]], 20).rot(Math.PI / 2, 'Y').rot(CROWN_ANGLE).move(0, 0, -0.5))
}

function caseBody(w) {
  const a = w.node('Case_Assembly')
  const c = CASE_R
  w.add(a, BRU, loft([[16.6, -4.2], [c - 1.4, -4.2]], 256))
  w.add(a, POL, loft([[c - 1.4, -4.2], [c, -3]], 256))
  w.add(a, BRU, loft([[c, -3], [c, 0.9]], 256))
  w.add(a, POL, loft([[c, 0.9], [c - 0.9, 2.1]], 256))
  w.add(a, BRU, loft([[c - 0.9, 2.1], [16.6, 2.1]], 256))
  w.add(a, POL, loft([[16.6, 2.1], [16.6, -4.2]], 192))
  w.add(a, NICKEL, loft([[16.6, -1.2], [15.4, -1.2]], 192))
  w.add(a, NICKEL, loft([[15.4, -1.2], [15.4, -1.8]], 192))
  w.add(a, NICKEL, loft([[15.4, -1.8], [16.6, -1.8]], 192))

  const profile = soften([[15, 1.75], [20, 1.7], [22.8, 0.4], [24.8, -2.4], [25.3, -4.9], [24, -5.8], [22.6, -4.6], [20.8, -3.9], [15, -3.9]], 3).reverse()
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const edges = new Geo()
      const body = prism(profile, 11, 14.8, { bevel: 0.55, both: true, edges })
      for (const [mat, g] of [[BRU, body], [POL, edges]]) {
        g.map((p, q, d) => [d, p, q])
        if (sx < 0) g.move(-25.8)
        if (sy < 0) g.rot(Math.PI)
        w.add(a, mat, g)
      }
    }
  for (const sy of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const turn = (g) => g.rot((sx * Math.PI) / 2, 'Y').move(0, sy * 23, -3)
      w.add(a, POL, turn(loft([[1, 14.815], [0.78, 14.76]], 32)))
      w.add(a, INK, turn(loft([[0.78, 14.81], [0, 14.81]], 32)))
      w.add(a, POL, turn(loft([[0.5, 14.81], [0.5, 14.84], [0.4, 14.88], [0, 14.89]], 24)))
      w.add(a, 'Engraving', loft([[0, 10.97], [0.62, 10.97]], 32).rot((sx * Math.PI) / 2, 'Y').move(0, sy * 23.4, -3.3))
    }
  }

  const guard = soften([[15.5, 3.75], [23.2, 3.75], [23.9, 4.4], [23.3, 6], [21, 8.8], [15.5, 11]], 3)
  const mirrored = [...guard].reverse().map(([x, y]) => [x, -y])
  for (const outline of [guard, mirrored]) {
    const edges = new Geo()
    w.add(a, BRU, prism(outline, -3.7, 1.3, { bevel: 0.5, both: true, edges }).rot(CROWN_ANGLE))
    w.add(a, POL, edges.rot(CROWN_ANGLE))
  }

  const m = new THREE.Matrix4()
    .makeRotationZ(CROWN_ANGLE)
    .multiply(new THREE.Matrix4().makeTranslation(22.7, 0, -1.1))
    .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2))
  w.node('Crown', a, m)
  const flute = (t) => 3.25 - 0.3 * (0.5 + 0.5 * Math.cos(48 * t)) ** 1.6
  const tube = (g) => g.rot(Math.PI / 2, 'Y').move(0, 0, -1.1)
  w.add('Crown', POL, loft([[1.7, -3.2], [1.7, 0.5]], 48))
  w.add(a, POL, tube(loft([[2.7, 20.6], [2.7, 21.95], [2.5, 22.15]], 64).add(loft([[2.5, 22.15], [1.75, 22.15]], 64))))
  w.add(a, 'Rubber', tube(loft([[2.05, 22.1], [2.05, 22.45], [1.7, 22.45]], 48)))
  w.add('Crown', POL, loft([[1.7, 0.5], [2.75, 0.5], [2.9, 0.62]], 96))
  w.add('Crown', POL, loft([[2.9, 0.62], [flute, 0.95]], 576))
  w.add('Crown', BRU, loft([[flute, 0.95], [flute, 3.3]], 576))
  w.add('Crown', POL, loft([[flute, 3.3], [2.6, 3.75]], 576))
  w.add('Crown', BRU, loft([[2.6, 3.75], [1.6, 3.95], [0, 4.02]], 72))
  for (const [r, width, z] of [[1.5, 0.16, 4], [0.55, 0.12, 4.03], [1, 0.12, 4.03]])
    w.add('Crown', INK, stroke(Array.from({ length: 49 }, (_, i) => [r * Math.cos((TAU * i) / 48), r * Math.sin((TAU * i) / 48)]), width, z))
}

function caseback(w) {
  const a = w.node('Caseback_Assembly')
  const RING = 'Steel_Radial'
  const back = (mat, geo) => w.add(a, mat, geo.flip())
  back(RING, loft([[12.2, 4], [17.7, 4]], 192))
  back(RING, loft([[17.7, 4], [17.7, 4.75]], 192))
  back(POL, loft([[17.7, 4.75], [17.45, 4.95]], 192))
  back(RING, loft([[17.45, 4.95], [17.1, 4.95]], 192))
  back(POL, loft([[17.1, 4.95], [16.45, 5.85], [16.25, 6]], 192))
  const seats = Array.from({ length: 6 }, (_, k) => [15.1 * Math.cos((TAU * k) / 6), 15.1 * Math.sin((TAU * k) / 6)])
  for (let k = 0; k < 6; k++) {
    const mid = 60 * k
    const edge = (r, sign) => Array.from({ length: 11 }, (_, i) => [r * Math.cos(rad(mid + sign * (i - 5))), r * Math.sin(rad(mid + sign * (i - 5)))])
    const patch = cap([[...edge(16.25, 1), ...edge(14, -1)], circle(0.98, 40, ...seats[k])], 6)
    const [c, s] = [Math.cos(rad(mid)), Math.sin(rad(mid))]
    patch.uv = patch.v.map(([x, y]) => [(rad(mid) + Math.atan2(y * c - x * s, x * c + y * s)) * 4, Math.hypot(x, y) / 10])
    back(RING, patch)
    back(RING, polarGrid(14, 16.25, mid + 5, mid + 55, 6, { segs: 50 }))
  }
  back(RING, polarGrid(13, 14, 0, 360, 6, { segs: 192, rings: 2 }))
  back(RING, loft([[13, 6], [12.62, 5.72]], 192))
  back(POL, loft([[12.62, 5.72], [12.5, 5.72]], 192))
  back(POL, loft([[12.5, 5.72], [12.28, 5.5]], 192))
  back(RING, loft([[12.28, 5.5], [12.28, 4]], 192))
  back('Rubber', loft([[12.28, 5.42], [12.1, 5.48], [11.92, 5.4], [11.9, 4.3]], 192))
  seats.forEach(([x, y], k) => {
    back(POL, loft([[0.98, 6], [0.78, 5.78]], 40).move(x, y))
    back(INK, loft([[0.78, 5.78], [0.78, 5.5], [0, 5.5]], 40).move(x, y))
    back(POL, new Geo().add(loft([[0.7, 5.5], [0.7, 5.82], [0.6, 5.9]], 40)).add(loft([[0.6, 5.9], [0, 5.9]], 40)).move(x, y))
    back(INK, prism(roundRect(1.2, 0.2, 0.05, 2), 5.9, 5.91).rot(k * 1.9 + 0.4).move(x, y))
  })
  const flat = () => 6.012
  back(INK, bend(text('MARINER 100', 0.86, 0, 1.12), 13.5, 0, flat))
  back(INK, bend(text('STAINLESS STEEL   WR 200M', 0.86, 0, 1.12), 13.5, Math.PI, flat, false))
  const glass = 'Sapphire_Back'
  back(glass, loft([[0, 4.5], [11.9, 4.5]], 128, 'planar'))
  back(glass, loft([[11.9, 4.5], [11.9, 5.2]], 128))
  back(glass, loft([[11.9, 5.2], [11.55, 5.5]], 128))
  back(glass, loft(Array.from({ length: 17 }, (_, i) => [11.55 * (1 - i / 16), 5.5 + 0.42 * (1 - (1 - i / 16) ** 2)]), 128, 'planar'))
  w.node('Gasket', a)
  const section = Array.from({ length: 15 }, (_, i) => [16.6 + 0.32 * Math.cos((TAU * i) / 14), -4 + 0.32 * Math.sin((TAU * i) / 14)])
  w.add('Gasket', 'Rubber', loft(section, 144))
}

function bracelet(w) {
  const a = w.node('Bracelet_Assembly')
  // The centre piece sits half a pitch towards the case on both sides; in row one the end link replaces it.
  const link = (side, first) => {
    const body = new Geo()
    const edge = new Geo()
    for (const [x, y, width] of [[-7.95, 0, 5.5], [0, -1.97 * side, 9.9], [7.95, 0, 5.5]]) {
      if (first && x === 0) continue
      const edges = new Geo()
      body.add(prism(roundRect(width, 3.78, 0.25, 3), -1.3, 1.3, { bevel: 0.28, both: true, edges }).move(x, y))
      edge.add(edges.move(x, y))
    }
    return [body.build(), edge.build()]
  }
  // Solid end link: its inner edge follows the round case, so no gap is left between the lugs.
  const endLink = (node, turn) => {
    for (const [x0, x1, reach] of [[-10.85, -5.05, 22.68], [-4.95, 4.95, 24.5], [5.05, 10.85, 22.68]]) {
      const fit = Array.from({ length: 25 }, (_, i) => {
        const x = x1 + ((x0 - x1) * i) / 24
        return [x, Math.sqrt(21.94 ** 2 - x * x)]
      })
      const edges = new Geo()
      const body = prism(ccw([[x0, reach], [x1, reach], ...fit]), -2.7, 0, { bevel: 0.24, both: true, edges, smooth: false })
      for (const [mat, g] of [[BRU, body], [POL, edges]]) w.add(node, mat, g.map((x, y, z) => [x, y, z + 0.55 - (y - 19) * 0.54]).rot(turn))
    }
  }
  for (const [side, tag] of [[1, 'Top'], [-1, 'Bottom']]) {
    const end = w.node(`End_Link_${tag}`, a)
    endLink(end, side > 0 ? 0 : Math.PI)
    // the spring bar and its two collars come off together with the end link
    w.add(end, POL, loft([[0.75, -11], [0.75, 11]], 20).rot(Math.PI / 2, 'Y').move(0, side * 23.4, -3.3))
    for (const sx of [-1, 1]) w.add(end, POL, loft([[1.05, 10.6], [1.05, 10.96]], 24).add(loft([[0.75, 10.6], [1.05, 10.6]], 24)).rot((sx * Math.PI) / 2, 'Y').move(0, side * 23.4, -3.3))
    const firstLink = link(side, true)
    const plainLink = link(side, false)
    for (let row = 1; row <= ROWS; row++) {
      const [bodyGeo, edgeGeo] = row === 1 ? firstLink : plainLink
      const name = w.node(`Link_${tag}_${String(row).padStart(2, '0')}`, a, linkPose(side, row, 0.09))
      w.mesh(`${name}__${BRU}`, bodyGeo, BRU, name)
      w.mesh(`${name}__${POL}`, edgeGeo, POL, name)
    }
  }
  const c = w.node('Clasp', a, linkPose(-1, ROWS + 1, 0.09))
  const edges = new Geo()
  w.add(c, BRU, prism(roundRect(17.4, 19, 0.5, 3), -0.9, 1.5, { bevel: 0.4, both: true, edges }).move(0, -7.6))
  w.add(c, POL, edges.move(0, -7.6))
  w.add(c, POL, prism(roundRect(15.4, 4.6, 0.8), 1.3, 2.1, { bevel: 0.3 }).move(0, -14.2))
  w.add(c, INK, text('MARINER', 1.7, 1.52, 1.12).move(0, -6.4))
  for (const s of [-1, 1]) w.add(c, POL, prism(roundRect(1, 3.2, 0.4), -0.4, 0.9, { bevel: 0.2, both: true }).move(s * 8.9, -7.6))
}

export function buildProceduralWatch() {
  const w = new Kit()
  for (const part of [crystal, bezel, hands, dial, movement, caseBody, caseback, bracelet]) part(w)
  return w.finish()
}
