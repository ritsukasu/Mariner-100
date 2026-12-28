import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { animate } from 'animejs'
import { free as open, isPhone } from '../lib/frame.js'
import { isFree, rt, useStore } from '../store.js'

// row: labels in the exploded view line up along the top or bottom edge.
// at: anchor in mm inside a named node. to: label offset from the anchor, in shares of the window.
// span: scroll range. `exploded` labels also show in the playground when the slider is open.
export const CALLOUTS = [
  { id: 'scale', node: 'Bezel_Assembly', at: [0, -18.6, 4.9], fixed: true, to: [-0.09, 0.2], span: [0.25, 0.37], title: 'Dive scale', note: '60 minutes' },
  { id: 'ratchet', node: 'Bezel_Assembly', at: [10.6, -18.4, 3.4], fixed: true, to: [0.07, 0.17], span: [0.25, 0.37], title: 'Unidirectional', note: '120 clicks' },
  { id: 'crystal', node: 'Crystal_Assembly', at: [0, 16.3, 4.5], row: 'top', to: [-0.075, 0], span: [0.485, 0.565], exploded: true, title: 'Mineral crystal', note: '1.8 mm, flat' },
  { id: 'bezel', node: 'Bezel_Assembly', at: [0, -21, 3.4], row: 'bottom', to: [-0.06, 0], span: [0.485, 0.565], exploded: true, title: 'Dive bezel', note: '120 teeth' },
  { id: 'hands', node: 'Hands_Assembly', at: [0, 0, 2.9], row: 'top', to: [-0.05, 0], span: [0.485, 0.565], exploded: true, title: 'Hands', note: 'With lume' },
  { id: 'dial', node: 'Dial_Assembly', at: [0, -15.5, 0.8], row: 'bottom', to: [-0.02, 0], span: [0.485, 0.565], exploded: true, title: 'Dial', note: 'Date at 3' },
  { id: 'movement', node: 'Movement_Assembly', at: [0, 15.1, -0.6], row: 'top', to: [-0.03, 0], span: [0.485, 0.565], exploded: true, title: 'Automatic caliber', note: '24 jewels' },
  { id: 'gasket', node: 'Gasket', at: [0, -16.6, -4], row: 'bottom', to: [-0.01, 0], span: [0.485, 0.565], exploded: true, title: 'Gasket', note: '20 bar' },
  { id: 'back', node: 'Caseback_Assembly', at: [0, 17.4, -4.6], row: 'top', to: [-0.03, 0], span: [0.485, 0.565], exploded: true, title: 'Display back', note: 'Sapphire, 6 screws' },
  { id: 'case', node: 'Case_Assembly', at: [0, 0, 0], row: 'top', to: [0, 0], span: [0.485, 0.565], exploded: true, phone: true, title: 'Case', note: '316L' },
  { id: 'balance', node: 'Balance', at: [0, 0, 0.5], to: [-0.3, -0.2], span: [0.705, 0.77], title: 'Balance', note: '8 beats a second' },
  { id: 'crown', node: 'Crown', at: [0, 0, 3.8], to: [0.07, 0.16], span: [0.79, 0.84], title: 'Screw-down crown', note: 'Two turns to open' },
]

// Phones: half width of each layer in mm, where its line starts.
const EDGE = { crystal: 16.5, bezel: 21.4, hands: 9, dial: 15.6, movement: 14.4, case: 20.5, gasket: 16.6, back: 17.4 }

const smooth = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

// Each label has one progress value, 0 to 1. The dot shows first, the line draws out to the label, then the text is uncovered.
const reveal = Object.fromEntries(CALLOUTS.map((c) => [c.id, { v: 0, was: -1, open: false, run: null, w: 0, h: 0, size: 0 }]))
const layers = CALLOUTS.filter((c) => c.exploded).map((c) => c.id)

function setOpen(id, open, calm) {
  const r = reveal[id]
  if (r.open === open) return
  r.open = open
  r.run?.cancel()
  if (calm) r.v = open ? 1 : 0
  else r.run = animate(r, open
    ? { v: 1, duration: 900, delay: Math.max(layers.indexOf(id), 0) * 80, ease: 'inOutCubic' }
    : { v: 0, duration: 280, ease: 'outQuad' })
}

// Projects each anchor to the screen and moves its label and leader line directly in the DOM.
export function CalloutTracker() {
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    if (!rt.nodes) return
    const s = useStore.getState()
    const free = isFree(s)
    const p = rt.progress
    const wide = !isPhone()
    const top = wide ? 76 : open.top + 10
    const footer = open.footer
    // From the front the layers stack up behind each other, so labels wait for a side view.
    const side = smooth(0.78, 0.6, Math.abs(camera.position.z) / camera.position.length())
    const rows = { top: [], bottom: [] }
    const placed = []
    const column = []
    const place = (c, label, line, x, y, w, h, lx, ly, up) => {
      label.style.transform = `translate(${lx.toFixed(1)}px, ${(up ? ly - h : ly).toFixed(1)}px)`
      line.setAttribute('d', `M${x.toFixed(1)} ${y.toFixed(1)}L${lx.toFixed(1)} ${ly.toFixed(1)}h${w}`)
      line.nextElementSibling.setAttribute('cx', x)
      line.nextElementSibling.setAttribute('cy', y)
    }
    const right = size.width - (wide ? 96 : 6)
    const gap = wide ? 10 : 3
    for (const c of CALLOUTS) {
      const r = reveal[c.id]
      const label = (r.label ??= document.getElementById(`co-${c.id}`))
      const line = (r.line ??= document.getElementById(`cl-${c.id}`))
      const node = rt.nodes[c.node]
      if (!label || !line || !node) continue
      const [a, b] = c.span
      let show = free ? (c.exploded ? side : 0) : smooth(a, a + 0.012, p) * (1 - smooth(b - 0.012, b, p))
      if (c.exploded) show *= smooth(0.85, 0.99, rt.explode)
      if (wide ? c.phone : c.id === 'ratchet' || (free && ['hands', 'case'].includes(c.id))) show = 0
      setOpen(c.id, r.open ? show > 0.35 : show > 0.6, rt.snap)
      if (r.v !== r.was) {
        r.was = r.v
        line.style.opacity = r.v > 0 ? 1 : 0
        line.style.strokeDashoffset = 1 - Math.min(r.v / 0.7, 1)
        line.nextElementSibling.style.opacity = Math.min(r.v * 8, 1)
        label.style.opacity = r.v > 0.5 ? 1 : 0
        label.style.clipPath = `inset(0 ${(100 - smooth(0.5, 1, r.v) * 100).toFixed(1)}% 0 0)`
      }
      if (r.v <= 0) {
        r.size = 0
        continue
      }
      if (r.size !== size.width) Object.assign(r, { size: size.width, w: label.offsetWidth, h: label.offsetHeight })
      if (c.fixed) {
        // stays put in space while the bezel turns underneath it
        v.set(...c.at)
        v.z += node.position.z
        node.parent.localToWorld(v)
      } else if (!wide && !free && c.exploded) node.localToWorld(v.set(0, EDGE[c.id], c.at[2]))
      else node.localToWorld(v.set(...c.at))
      v.project(camera)
      const x = (v.x * 0.5 + 0.5) * size.width
      const y = (0.5 - v.y * 0.5) * size.height
      const { w, h } = r
      if (!wide && !free && c.exploded) {
        column.push({ label, line, x, y, w, h })
        continue
      }
      const lx = Math.min(Math.max(x + c.to[0] * size.width, 12), right - w)
      if (c.row) {
        rows[c.row].push({ c, label, line, x, y, w, h, lx })
        continue
      }
      const up = c.to[1] < 0
      let ly = Math.min(Math.max(y + c.to[1] * (wide ? 1 : 0.8) * size.height, up ? top + h : top), (wide ? size.height - footer : open.bottom) - (up ? 12 : h + 12))
      // near the edges two labels can be pushed together, so the later one steps up a line
      if (placed.some((o) => lx < o.lx + o.w && o.lx < lx + w && Math.abs(o.ly - ly) < h + 4)) ly -= h + 10
      placed.push({ lx, ly, w })
      place(c, label, line, x, y, w, h, lx, ly, up)
    }
    // Phones list the layers down the right side, in the order they are stacked.
    column.sort((m, n) => m.y - n.y)
    column.forEach((r, i) => (r.ly = i ? Math.max(r.y, column[i - 1].ly + 25) : r.y))
    for (const { label, line, x, y, h, ly } of column) {
      const lx = size.width * 0.665
      label.style.transform = `translate(${lx.toFixed(1)}px, ${(ly - h / 2).toFixed(1)}px)`
      line.setAttribute('d', `M${x.toFixed(1)} ${y.toFixed(1)}L${(lx - 8).toFixed(1)} ${ly.toFixed(1)}H${lx.toFixed(1)}`)
      line.nextElementSibling.setAttribute('cx', x)
      line.nextElementSibling.setAttribute('cy', y)
    }
    // Rows are packed left to right, then nudged back inside the frame, so labels never overlap.
    for (const [name, row] of Object.entries(rows)) {
      row.sort((m, n) => m.x - n.x)
      row.forEach((r, i) => i && (r.lx = Math.max(r.lx, row[i - 1].lx + row[i - 1].w + gap)))
      let limit = right
      for (const r of [...row].reverse()) {
        r.lx = Math.min(r.lx, limit - r.w)
        limit = r.lx - gap
      }
      for (const r of row) {
        const ly = name === 'top' ? (wide ? 72 : top) + r.h : (wide ? size.height - footer - 16 : open.bottom - 12) - r.h
        place(r.c, r.label, r.line, r.x, r.y, r.w, r.h, r.lx, ly, name === 'top')
      }
    }
  })
  return null
}

export function CalloutLayer() {
  return (
    <div className="callouts" aria-hidden="true">
      <svg>
        {CALLOUTS.map((c) => (
          <g key={c.id}>
            <path id={`cl-${c.id}`} pathLength="1" strokeDasharray="1" style={{ opacity: 0 }} />
            <circle r="2.5" style={{ opacity: 0 }} />
          </g>
        ))}
      </svg>
      {CALLOUTS.map((c) => (
        <div key={c.id} id={`co-${c.id}`} style={{ opacity: 0 }}>
          <b>{c.id === 'movement' ? <><i>Automatic </i>caliber</> : c.title}</b>
          <span>{c.note}</span>
        </div>
      ))}
    </div>
  )
}
