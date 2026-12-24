// Geometry kernel for the fallback model. It mirrors the helpers in blender/build_mariner100.py:
// a loft around Z, chamfered prisms, flat prints and mesh lettering. Units are millimetres.
import * as THREE from 'three'
import { Font } from 'three/addons/loaders/FontLoader.js'
import outlines from './syne-outlines.json'

export const TAU = Math.PI * 2
const font = new Font(outlines)

export class Geo {
  v = []
  f = []
  uv = []
  add(o) {
    const n = this.v.length
    for (const p of o.v) this.v.push(p)
    for (const p of o.uv) this.uv.push(p)
    for (const [a, b, c] of o.f) this.f.push([a + n, b + n, c + n])
    return this
  }
  map(fn) {
    this.v = this.v.map((p) => fn(...p))
    return this
  }
  move(x = 0, y = 0, z = 0) {
    return this.map((a, b, c) => [a + x, b + y, c + z])
  }
  rot(t, axis = 'Z') {
    const c = Math.cos(t)
    const s = Math.sin(t)
    if (axis === 'X') return this.map((x, y, z) => [x, y * c - z * s, y * s + z * c])
    if (axis === 'Y') return this.map((x, y, z) => [x * c + z * s, y, z * c - x * s])
    return this.map((x, y, z) => [x * c - y * s, x * s + y * c, z])
  }
  // The last strip of a loft jumps from 360 degrees back to 0 in U. Give it its own vertices
  // that carry on past 360, keeping the smooth normals, so the brushing has no visible join.
  closeSeam(g, count) {
    const pos = [...g.attributes.position.array]
    const nor = [...g.attributes.normal.array]
    const uv = this.uv.map((p) => [...p])
    const twin = new Map()
    const index = this.f.map((face) => {
      const us = face.map((i) => this.uv[i][0])
      if (Math.max(...us) - Math.min(...us) <= 12) return face
      return face.map((i) => {
        if (this.uv[i][0] >= 12) return i
        if (!twin.has(i)) {
          twin.set(i, count + twin.size)
          for (let k = 0; k < 3; k++) {
            pos.push(pos[i * 3 + k])
            nor.push(nor[i * 3 + k])
          }
          uv.push([this.uv[i][0] + 4 * TAU, this.uv[i][1]])
        }
        return twin.get(i)
      })
    })
    if (!twin.size) return g
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2))
    g.setIndex(index.flat())
    return g
  }
  flip() {
    return this.rot(Math.PI, 'Y')
  }
  build() {
    const g = new THREE.BufferGeometry()
    const count = this.v.length
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.v.flat(), 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv.flat(), 2))
    g.setIndex(this.f.flat())
    g.computeVertexNormals()
    return this.closeSeam(g, count)
  }
}

export function loft(points, segs = 192, uv = 'wrap') {
  const g = new Geo()
  let along = 0
  let prev = null
  for (const [r, z] of points) {
    const radius = typeof r === 'function' ? r : () => r
    const r0 = radius(0)
    if (prev) along += Math.hypot(r0 - prev[0], z - prev[1])
    prev = [r0, z]
    for (let i = 0; i < segs; i++) {
      const t = (TAU * i) / segs
      const x = radius(t) * Math.cos(t)
      const y = radius(t) * Math.sin(t)
      g.v.push([x, y, z])
      g.uv.push(uv === 'planar' ? [x / 10, y / 10] : [t * 4, along / 10])
    }
  }
  for (let j = 0; j < points.length - 1; j++)
    for (let i = 0; i < segs; i++) {
      const k = (i + 1) % segs
      const [a, b, c, d] = [j * segs + i, j * segs + k, (j + 1) * segs + k, (j + 1) * segs + i]
      g.f.push([a, b, c], [a, c, d])
    }
  return g
}

export function inset(poly, d) {
  const n = poly.length
  return poly.map(([bx, by], i) => {
    const [ax, ay] = poly[(i + n - 1) % n]
    const [cx, cy] = poly[(i + 1) % n]
    const l1 = Math.hypot(bx - ax, by - ay) || 1
    const l2 = Math.hypot(cx - bx, cy - by) || 1
    const mx = (ay - by) / l1 + (by - cy) / l2
    const my = (bx - ax) / l1 + (cx - bx) / l2
    const s = (d * 2) / Math.max(mx * mx + my * my, 1)
    return [bx + mx * s, by + my * s]
  })
}

export function cap(loops, z, up = true) {
  const g = new Geo()
  const v2 = loops.map((l) => l.map(([x, y]) => new THREE.Vector2(x, y)))
  const flat = loops.flat()
  g.v = flat.map(([x, y]) => [x, y, z])
  g.uv = flat.map(([x, y]) => [x / 10, y / 10])
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1))) {
    const [A, B, C] = [flat[a], flat[b], flat[c]]
    const ccw = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0
    g.f.push(ccw === up ? [a, b, c] : [a, c, b])
  }
  return g
}

export function wall(lower, z0, upper, z1, smooth = true) {
  const g = new Geo()
  const n = lower.length
  if (smooth) {
    for (const [loop, z] of [[lower, z0], [upper, z1]])
      loop.forEach(([x, y], i) => {
        g.v.push([x, y, z])
        g.uv.push([(i / n) * 4, z / 10])
      })
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n
      g.f.push([i, k, n + k], [i, n + k, n + i])
    }
  } else {
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n
      const b = g.v.length
      g.v.push([...lower[i], z0], [...lower[k], z0], [...upper[k], z1], [...upper[i], z1])
      g.uv.push([0, z0 / 10], [0.4, z0 / 10], [0.4, z1 / 10], [0, z1 / 10])
      g.f.push([b, b + 1, b + 2], [b, b + 2, b + 3])
    }
  }
  return g
}

export function prism(outline, z0, z1, { bevel = 0, holes = [], smooth = true, both = false, edges = null } = {}) {
  const g = new Geo()
  const rim = edges ?? g
  const inner = bevel ? inset(outline, bevel) : outline
  const low = both ? z0 + bevel : z0
  g.add(wall(outline, low, outline, z1 - bevel, smooth))
  if (bevel) {
    rim.add(wall(outline, z1 - bevel, inner, z1, smooth))
    if (both) rim.add(wall(inner, z0, outline, low, smooth))
  }
  g.add(cap([inner, ...holes], z1))
  g.add(cap([both ? inner : outline, ...holes], z0, false))
  for (const hole of holes) {
    const back = [...hole].reverse()
    g.add(wall(back, z0, back, z1, smooth))
  }
  return g
}

export const circle = (r, segs = 48, cx = 0, cy = 0) =>
  Array.from({ length: segs }, (_, i) => [cx + r * Math.cos((TAU * i) / segs), cy + r * Math.sin((TAU * i) / segs)])

export function roundRect(w, h, r, segs = 6) {
  const out = []
  const corners = [[w / 2 - r, h / 2 - r], [r - w / 2, h / 2 - r], [r - w / 2, r - h / 2], [w / 2 - r, r - h / 2]]
  corners.forEach(([cx, cy], q) => {
    for (let i = 0; i <= segs; i++) {
      const a = ((q + i / segs) * Math.PI) / 2
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
    }
  })
  return out
}

export function soften(poly, times = 3) {
  for (let t = 0; t < times; t++)
    poly = poly.flatMap(([ax, ay], i) => {
      const [bx, by] = poly[(i + 1) % poly.length]
      return [[ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]]
    })
  return poly
}

export function gear(teeth, r, depth = 0.55) {
  const profile = [[0, r - depth], [0.28, r - depth], [0.42, r], [0.62, r], [0.78, r - depth]]
  return Array.from({ length: teeth }, (_, i) =>
    profile.map(([f, rad]) => {
      const a = (TAU * (i + f)) / teeth
      return [rad * Math.cos(a), rad * Math.sin(a)]
    }),
  ).flat()
}

// Flat annular sector meshed along radius and angle (degrees), so brushed UVs stay true.
export function polarGrid(r0, r1, d0, d1, z, { insetBy = 0, segs = 64, rings = 4, radial = false } = {}) {
  const g = new Geo()
  const rad = Math.PI / 180
  for (let j = 0; j <= rings; j++) {
    const r = r0 + insetBy + ((r1 - r0 - 2 * insetBy) * j) / rings
    const trim = Math.asin(Math.min(insetBy / r, 1))
    const a0 = d0 * rad + trim
    const a1 = d1 * rad - trim
    for (let i = 0; i <= segs; i++) {
      const t = a0 + ((a1 - a0) * i) / segs
      g.v.push([r * Math.cos(t), r * Math.sin(t), z])
      g.uv.push(radial ? [r / 10, t * 3] : [t * 4, r / 10])
    }
  }
  const n = segs + 1
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < segs; i++) {
      const k = j * n + i
      g.f.push([k, k + n, k + n + 1], [k, k + n + 1, k + 1])
    }
  return g
}

export function ribbon(path, width, segs = 10) {
  const h = width / 2
  const n = path.length
  const dirs = path.map((_, i) => {
    const a = path[Math.max(i - 1, 0)]
    const b = path[Math.min(i + 1, n - 1)]
    return Math.atan2(b[1] - a[1], b[0] - a[0])
  })
  const right = path.map(([x, y], i) => [x + h * Math.sin(dirs[i]), y - h * Math.cos(dirs[i])])
  const left = path.map(([x, y], i) => [x - h * Math.sin(dirs[i]), y + h * Math.cos(dirs[i])])
  const end = (p, d) =>
    Array.from({ length: segs - 1 }, (_, i) => {
      const t = d + Math.PI * ((i + 1) / segs - 0.5)
      return [p[0] + h * Math.cos(t), p[1] + h * Math.sin(t)]
    })
  return [...right, ...end(path[n - 1], dirs[n - 1]), ...left.reverse(), ...end(path[0], dirs[0] + Math.PI)]
}

export function spline(points, steps = 8) {
  const p = [points[0], ...points, points[points.length - 1]]
  const out = []
  for (let i = 1; i < p.length - 2; i++)
    for (let k = 0; k < steps; k++) {
      const t = k / steps
      const at = (c) =>
        0.5 * (2 * p[i][c] + (p[i + 1][c] - p[i - 1][c]) * t + (2 * p[i - 1][c] - 5 * p[i][c] + 4 * p[i + 1][c] - p[i + 2][c]) * t * t +
          (3 * p[i][c] - p[i - 1][c] - 3 * p[i + 1][c] + p[i + 2][c]) * t ** 3)
      out.push([at(0), at(1)])
    }
  return [...out, points[points.length - 1]]
}

export function ccw(poly) {
  const area = poly.reduce((s, p, i) => {
    const q = poly[(i + 1) % poly.length]
    return s + p[0] * q[1] - q[0] * p[1]
  }, 0)
  return area > 0 ? poly : [...poly].reverse()
}

// Lume filling. U runs from 0 at the rim to 1 inside, and the material dims the glow by it.
export function lumePad(outline, z0, z1, bevel = 0.04, soft = 0.3) {
  const top = inset(outline, bevel)
  const core = inset(outline, bevel + soft)
  const g = new Geo().add(wall(outline, z0, outline, z1 - bevel, false)).add(wall(outline, z1 - bevel, top, z1, false))
  g.uv = g.v.map(() => [0, 0])
  const band = wall(top, z1, core, z1)
  band.uv = band.v.map((_, i) => [i < top.length ? 0 : 1, 0])
  const inner = cap([core], z1)
  inner.uv = inner.v.map(() => [1, 0])
  return g.add(band).add(inner)
}

export function sector(r0, r1, a0, a1, z) {
  const g = new Geo()
  const n = Math.max(1, Math.floor(Math.abs(a1 - a0) / 0.03))
  for (let i = 0; i <= n; i++) {
    const a = Math.PI / 2 - (a0 + ((a1 - a0) * i) / n)
    for (const r of [r0, r1]) {
      g.v.push([r * Math.cos(a), r * Math.sin(a), z(r)])
      g.uv.push([r / 10, a])
    }
  }
  for (let i = 0; i < n; i++) g.f.push([2 * i, 2 * i + 1, 2 * i + 3], [2 * i, 2 * i + 3, 2 * i + 2])
  return g
}

export function radialBar(r0, r1, width, minute, z) {
  const g = new Geo()
  const h = width / 2
  g.v = [[-h, r0, z(r0)], [h, r0, z(r0)], [h, r1, z(r1)], [-h, r1, z(r1)]]
  g.uv = [[0, 0], [1, 0], [1, 1], [0, 1]]
  g.f = [[0, 1, 2], [0, 2, 3]]
  return g.rot((-TAU * minute) / 60)
}

export function stroke(points, width, z) {
  const g = new Geo()
  const h = width / 2
  const n = points.length
  points.forEach(([x, y], i) => {
    const a = points[Math.max(i - 1, 0)]
    const b = points[Math.min(i + 1, n - 1)]
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const dx = (b[0] - a[0]) / l
    const dy = (b[1] - a[1]) / l
    g.v.push([x + dy * h, y - dx * h, z], [x - dy * h, y + dx * h, z])
    g.uv.push([0, 0], [0, 1])
  })
  for (let i = 0; i < n - 1; i++) g.f.push([2 * i, 2 * i + 2, 2 * i + 3], [2 * i, 2 * i + 3, 2 * i + 1])
  return g
}

const FONT_SCALE = 0.855 // Blender sizes type slightly smaller than three.js does
export function text(body, size, z = 0, spacing = 1) {
  const g = new Geo()
  const s = size * FONT_SCALE
  let pen = 0
  for (const ch of body) {
    const shapes = font.generateShapes(ch, s)
    if (shapes.length) {
      const geo = new THREE.ShapeGeometry(shapes, 5)
      const p = geo.attributes.position
      const part = new Geo()
      for (let i = 0; i < p.count; i++) {
        part.v.push([p.getX(i) + pen, p.getY(i), z])
        part.uv.push([0, 0])
      }
      const idx = geo.index.array
      for (let i = 0; i < idx.length; i += 3) part.f.push([idx[i], idx[i + 1], idx[i + 2]])
      g.add(part)
      geo.dispose()
    }
    pen += (outlines.glyphs[ch].ha / outlines.resolution) * s * spacing
  }
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of g.v) {
    box[0] = Math.min(box[0], x)
    box[1] = Math.min(box[1], y)
    box[2] = Math.max(box[2], x)
    box[3] = Math.max(box[3], y)
  }
  return g.move(-(box[0] + box[2]) / 2, -(box[1] + box[3]) / 2)
}

export function bend(g, r, clock, surface, upright = true) {
  const a0 = Math.PI / 2 - clock
  return g.map((x, y) => {
    const rad = upright ? r + y : r - y
    const a = upright ? a0 - x / r : a0 + x / r
    return [rad * Math.cos(a), rad * Math.sin(a), surface(rad)]
  })
}
