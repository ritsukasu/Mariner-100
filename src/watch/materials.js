import * as THREE from 'three'

// Shared by every steel surface: underwater caustics are added on top of the studio lighting.
export const water = { uTime: { value: 0 }, uDeep: { value: 0 } }

function withCaustics(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = water.uTime
    shader.uniforms.uDeep = water.uDeep
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCw; varying vec3 vCn;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvCw = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvCn = normalize(mat3(modelMatrix) * objectNormal);',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCw; varying vec3 vCn;
        uniform float uTime; uniform float uDeep;
        float caustic(vec2 p) {
          float t = uTime * .45 + 20.; vec2 i = p; float c = 1.;
          for (int n = 0; n < 4; n++) {
            float k = t * (1. - 3.5 / float(n + 1));
            i = p + vec2(cos(k - i.x) + sin(k + i.y), sin(k - i.y) + cos(k + i.x));
            c += 1. / length(vec2(p.x / (sin(i.x + k) / .005), p.y / (cos(i.y + k) / .005)));
          }
          return pow(abs(1.17 - pow(c / 4., 1.4)), 8.);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uDeep > .001) {
          vec2 q = mod(vCw.xy * 1.5 + vCw.z * .7, 6.2831853) - 250.;
          float up = .35 + .65 * smoothstep(-.4, .9, vCn.y);
          totalEmissiveRadiance += vec3(.20, .50, .42) * smoothstep(.3, 1.3, caustic(q)) * up * uDeep * .3;
        }`,
      )
  }
  return mat
}

// Two-tone insert: top half (45-0-15) and bottom half (15-30-45), split in the bezel's own space.
export const insert = { uSecond: { value: new THREE.Color('#046A4D') } }

function withSplit(mat) {
  const caustics = mat.onBeforeCompile
  mat.onBeforeCompile = (shader) => {
    caustics(shader)
    shader.uniforms.uSecond = insert.uSecond
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vHalf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHalf = position.y;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHalf; uniform vec3 uSecond;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float edge = max(fwidth(vHalf), 1e-4);
        diffuseColor.rgb = mix(uSecond, diffuseColor.rgb, smoothstep(-edge, edge, vHalf));`)
  }
  mat.customProgramCacheKey = () => 'split-insert'
  return mat
}

// Lume geometry carries U = 0 at the rim and 1 inside, so each plot is brightest in the middle.
function withFalloff(mat) {
  mat.defines = { ...mat.defines, USE_UV: '' }
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(.34, 1., smoothstep(0., 1., vUv.x));',
    )
  }
  return mat
}

// Geneva stripes: broad parallel bands, each one ground at a slight angle to the next.
function genevaTextures() {
  const make = (paint) => {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 256
    const g = c.getContext('2d')
    const img = g.createImageData(256, 256)
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 256; x++) {
        const v = paint((x % 128) / 128, y)
        img.data.set([v, v, v, 255], (y * 256 + x) * 4)
      }
    g.putImageData(img, 0, 0)
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(3.1, 3.1)
    t.rotation = 0.55
    t.anisotropy = 8
    return t
  }
  const grain = Array.from({ length: 256 }, () => Math.random())
  const map = make((u, y) => 150 + 95 * Math.pow(u, 0.8) + grain[y] * 8)
  map.colorSpace = THREE.SRGBColorSpace
  return { map, bump: make((u) => 255 * (0.5 - 0.5 * Math.cos(u * Math.PI))) }
}

// Perlage: rows of small overlapping polished spots, each with its own turning marks.
function perlageTexture() {
  const size = 512
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  g.fillStyle = '#b9b7b0'
  g.fillRect(0, 0, size, size)
  const step = 64
  const r = 47
  for (let row = -1; row <= size / step + 1; row++)
    for (let col = -1; col <= size / step + 1; col++) {
      const x = col * step + (row % 2 ? step / 2 : 0)
      const y = row * step
      const shade = g.createConicGradient(0.6, x, y)
      for (const [at, v] of [[0, 232], [0.13, 150], [0.27, 205], [0.5, 238], [0.64, 146], [0.78, 208], [1, 232]]) shade.addColorStop(at, `rgb(${v},${v - 2},${v - 8})`)
      g.fillStyle = shade
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fill()
      g.lineWidth = 1
      for (let k = 6; k < r; k += 4) {
        g.strokeStyle = `rgba(${k % 8 ? 255 : 60},${k % 8 ? 255 : 60},${k % 8 ? 250 : 58},.13)`
        g.beginPath()
        g.arc(x, y, k, 0, Math.PI * 2)
        g.stroke()
      }
      g.strokeStyle = 'rgba(70,68,62,.5)'
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.stroke()
    }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(0.72, 0.72)
  t.anisotropy = 8
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function brushedTexture() {
  const [w, h] = [512, 512]
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  g.fillStyle = 'rgb(150,150,150)'
  g.fillRect(0, 0, w, h)
  for (let i = 0; i < 5200; i++) {
    const v = 95 + Math.random() * 120
    g.fillStyle = `rgba(${v},${v},${v},${0.12 + Math.random() * 0.3})`
    const len = 60 + Math.random() * 400
    const x = Math.random() * w
    const y = Math.random() * h
    g.fillRect(x, y, len, 1)
    g.fillRect(x - w, y, len, 1)
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(9 / (8 * Math.PI), 1.6) // nine whole tiles per turn
  t.anisotropy = 8
  return t
}

let table = null

export function watchMaterials() {
  if (table) return table
  const brushed = brushedTexture()
  const geneva = genevaTextures()
  const perlage = perlageTexture()
  const P = (o) => new THREE.MeshPhysicalMaterial(o)
  table = {
    Steel_Brushed: withCaustics(P({ color: '#b9bec3', metalness: 0.92, roughness: 0.46, roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.18, anisotropy: 0.55 })),
    Steel_Polished: withCaustics(P({ color: '#d9dde1', metalness: 1, roughness: 0.09 })),
    Bezel_Insert: withSplit(withCaustics(P({ color: '#046A4D', metalness: 0.4, roughness: 0.5, clearcoat: 0.12, clearcoatRoughness: 0.2, envMapIntensity: 0.32 }))),
    Dial_Obsidian: P({ color: '#0B0D0E', metalness: 0.5, roughness: 0.44, anisotropy: 0.7, anisotropyRotation: Math.PI / 2 }),
    Lume_SuperLumiNova: withFalloff(new THREE.MeshStandardMaterial({ color: '#e3efe6', roughness: 0.5, emissive: '#82F7C1', emissiveIntensity: 0 })),
    // Black and additive: the glass contributes only its reflections (IOR 1.52). A transmission pass
    // would draw the scene twice and resample the dial, which visibly softens the printing.
    Crystal_Mineral: P({ color: '#000000', ior: 1.52, roughness: 0.01, envMapIntensity: 0.45, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    Date_Lens: P({ color: '#000000', ior: 1.5, roughness: 0.02, envMapIntensity: 0.5, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    Date_Wheel: new THREE.MeshStandardMaterial({ color: '#f3f1ea', roughness: 0.75 }),
    Steel_Dark: P({ color: '#5b6168', metalness: 1, roughness: 0.26 }),
    Print_White: new THREE.MeshStandardMaterial({ color: '#eef1f2', roughness: 0.55, side: THREE.DoubleSide }),
    Print_Black: new THREE.MeshStandardMaterial({ color: '#0a0b0c', roughness: 0.6 }),
    Accent_Crimson: P({ color: '#D9232E', roughness: 0.32, clearcoat: 0.6 }),
    Engraving: new THREE.MeshStandardMaterial({ color: '#1b1f23', metalness: 0.4, roughness: 0.7 }),
    Rubber: new THREE.MeshStandardMaterial({ color: '#17191c', roughness: 0.62 }),
    Movement_Nickel: P({ envMapIntensity: 1.7, color: '#b3ada0', metalness: 0.95, roughness: 0.4, roughnessMap: brushed, anisotropy: 0.4 }),
    Movement_Brass: P({ envMapIntensity: 1.7, color: '#d2a04c', metalness: 1, roughness: 0.27 }),
    Movement_Geneva: P({ envMapIntensity: 1.7, color: '#f1f2f2', metalness: 0.7, roughness: 0.34, map: geneva.map, bumpMap: geneva.bump, bumpScale: 1.2 }),
    Movement_Perlage: P({ envMapIntensity: 1.7, color: '#eceded', metalness: 0.7, roughness: 0.36, map: perlage, bumpMap: perlage, bumpScale: 0.6 }),
    Steel_Radial: withCaustics(P({ color: '#a3a9af', metalness: 1, roughness: 0.42, roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.14, anisotropy: 0.85 })),
    Rotor_Steel: P({ color: '#b4b9be', metalness: 0.92, roughness: 0.44, roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.12, anisotropy: 0.8 }),
    Screw_Blued: P({ color: '#2f62e0', metalness: 0.8, roughness: 0.24 }),
    Sapphire_Back: P({ color: '#000000', ior: 1.77, roughness: 0.01, envMapIntensity: 0.34, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    Jewel_Ruby: P({ color: '#C81047', roughness: 0.06, clearcoat: 1, emissive: '#4a0014', emissiveIntensity: 0.6 }),
  }
  // The brushing relief is finer than a phone pixel, where it only costs time and shimmers. Roughness keeps the grain.
  if (matchMedia('(pointer: coarse)').matches) for (const name of ['Steel_Brushed', 'Steel_Radial', 'Rotor_Steel']) table[name].bumpMap = null
  for (const [name, m] of Object.entries(table)) m.name = name
  return table
}
