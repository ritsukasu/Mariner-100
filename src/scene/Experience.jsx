import { Suspense, use, useEffect, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { rt, useStore } from '../store.js'
import { loadWatch } from '../watch/loadWatch.js'
import { Watch } from '../watch/Watch.jsx'
import { Backdrop, Studio } from './Studio.jsx'
import { CalloutTracker } from './Callouts.jsx'
import { Director } from './Director.jsx'

const model = loadWatch()
const TEST = import.meta.env.MODE === 'test'

function Model() {
  const { root } = use(model)
  const get = useThree((s) => s.get)
  const drawn = useRef(0)
  useFrame(() => {
    // The first frames draw every part, hidden behind the loading screen. Shaders and textures are
    // ready after that, so scrolling to a new part never has to wait for them.
    if (rt.warm) return
    const { scene } = get()
    if (drawn.current === 0) scene.traverse((o) => o.isMesh && ((o.userData.cull = o.frustumCulled), (o.frustumCulled = false)))
    if (++drawn.current < 4) return
    scene.traverse((o) => o.isMesh && o.userData.cull !== undefined && (o.frustumCulled = o.userData.cull))
    rt.warm = true
    useStore.setState({ ready: true })
  })
  return <Watch root={root} />
}

function Post({ lite }) {
  const bloom = useRef()
  useFrame(() => {
    // Lume is the only thing above half brightness once the studio is off, so a low threshold isolates it.
    const b = bloom.current
    if (!b) return
    b.intensity = 0.05 + rt.lume * 0.6
    b.luminanceMaterial.threshold = 1 - rt.lume * 0.62
    b.mipmapBlurPass.radius = 0.68 - rt.lume * 0.26
  })
  return (
    <EffectComposer multisampling={lite ? 2 : 4}>
      <Bloom ref={bloom} mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.2} intensity={0.05} radius={0.68} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}

// The glow pass is the heaviest thing on a phone and only night lume shows it, so it stays off until then.
function PhonePost() {
  const lume = useStore((s) => s.lume)
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (lume) return void setOn(true)
    const t = setTimeout(() => setOn(false), 1500)
    return () => clearTimeout(t)
  }, [lume])
  return on ? <Post lite /> : null
}

export function Experience() {
  const [lite] = useState(() => matchMedia('(pointer: coarse)').matches || innerWidth < 820)
  const [dpr, setDpr] = useState(() => Math.min(devicePixelRatio, lite ? 1.5 : 2))
  return (
    <Canvas shadows="percentage" dpr={TEST ? 1 : dpr} frameloop={TEST ? 'never' : 'always'}
      camera={{ fov: 28, near: 0.5, far: 80, position: [-6, 2, 9] }}
      gl={{ antialias: lite, powerPreference: 'high-performance' }}
      onCreated={(state) => TEST && (window.__stage = { state, rt, useStore })}>
      {/* fixed limits: the defaults follow the refresh rate, which marks a 120 Hz phone running at 55 fps as slow.
          Pixel count is the main cost, so a phone under 48 fps drops resolution until it keeps up. */}
      <PerformanceMonitor bounds={() => (lite ? [48, 60] : [42, 60])} onDecline={() => setDpr((d) => Math.max(1, d - 0.25))} />
      <Director />
      <Backdrop />
      <Studio lite={lite} />
      <Suspense fallback={null}>
        <Model />
      </Suspense>
      <CalloutTracker />
      {lite ? <PhonePost /> : <Post />}
    </Canvas>
  )
}
