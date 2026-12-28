import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { text } from './kernel.js'

export const ASSEMBLIES = [
  'Crystal_Assembly', 'Bezel_Assembly', 'Hands_Assembly', 'Dial_Assembly',
  'Movement_Assembly', 'Case_Assembly', 'Caseback_Assembly', 'Bracelet_Assembly',
]

// The Blender export wins. If it is missing or incomplete, build the same watch here instead.
// `text` cuts the numerals for the date wheel in the browser.
export const loadWatch = async (url) => ({ ...(await loadModel(url)), text })

// The model is packed by tools/pack_model.mjs. Some servers unzip it on the way, so look before unzipping it here.
async function download(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  const file = await res.blob()
  const [a, b] = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  if (a !== 0x1f || b !== 0x8b) return file.arrayBuffer()
  return new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

async function loadModel(url = `${import.meta.env.BASE_URL}models/mariner-100.glb.gz`) {
  try {
    const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await download(url), '')
    const missing = ASSEMBLIES.filter((n) => !scene.getObjectByName(n))
    if (missing.length) throw new Error(`Model is missing ${missing.join(', ')}`)
    return { root: scene, source: 'blender' }
  } catch (err) {
    console.info('Using the built-in model:', err.message)
    const { buildProceduralWatch } = await import('./proceduralWatch.js')
    return { root: buildProceduralWatch(), source: 'procedural' }
  }
}
