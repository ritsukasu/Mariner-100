import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export const ASSEMBLIES = [
  'Crystal_Assembly', 'Bezel_Assembly', 'Hands_Assembly', 'Dial_Assembly',
  'Movement_Assembly', 'Case_Assembly', 'Caseback_Assembly', 'Bracelet_Assembly',
]

// The Blender export wins. If it is missing or incomplete, build the same watch here instead.
export async function loadWatch(url = `${import.meta.env.BASE_URL}models/mariner-100.glb`) {
  try {
    const { scene } = await new GLTFLoader().loadAsync(url)
    const missing = ASSEMBLIES.filter((n) => !scene.getObjectByName(n))
    if (missing.length) throw new Error(`Model is missing ${missing.join(', ')}`)
    return { root: scene, source: 'blender' }
  } catch (err) {
    console.info('Using the built-in model:', err.message)
    const { buildProceduralWatch } = await import('./proceduralWatch.js')
    return { root: buildProceduralWatch(), source: 'procedural' }
  }
}
