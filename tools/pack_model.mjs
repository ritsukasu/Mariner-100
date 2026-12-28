// Packs the Blender export for the web: about 4 MB down to 0.4 MB, with every part and vertex kept.
//   npm run pack-model -- path/to/export.glb
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { dedup, prune, quantize, reorder, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'

const from = process.argv[2] ?? 'mariner-100.glb'
const to = fileURLToPath(new URL('../public/models/mariner-100.glb.gz', import.meta.url))

await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(from)
doc.setLogger(new Logger(Logger.Verbosity.ERROR))
await doc.transform(
  dedup(),
  weld(),
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  // positions to a few thousandths of a millimeter; normals fine enough that polished steel reflects cleanly
  quantize({ quantizePosition: 14, quantizeNormal: 12, quantizeTexcoord: 14, cleanup: false }),
  prune({ keepAttributes: true, keepLeaves: true, keepExtras: true }),
)
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: 'quantize' }) // `filter` is smaller but rounds normals to 8 bits
const packed = gzipSync(await io.writeBinary(doc), { level: 9 })
writeFileSync(to, packed)
console.log(`${from}: ${(readFileSync(from).length / 1e6).toFixed(2)} MB -> ${(packed.length / 1e6).toFixed(2)} MB`)
