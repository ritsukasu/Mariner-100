import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { rt } from '../store.js'

export default function Post({ lite }) {
  const bloom = useRef()
  useFrame(() => {
    // Lume is the only thing above half brightness once the studio is off, so a low threshold isolates it.
    const b = bloom.current
    if (!b) return
    b.intensity = rt.lume * 0.65
    b.luminanceMaterial.threshold = 1 - rt.lume * 0.62
    b.mipmapBlurPass.radius = 0.68 - rt.lume * 0.26
  })
  return (
    <EffectComposer multisampling={lite ? 2 : 4}>
      <Bloom ref={bloom} mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.2} intensity={0} radius={0.68} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}
