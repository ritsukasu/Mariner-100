import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer } from '@react-three/drei'
import * as THREE from 'three'
import { shownTime } from '../watch/crown.js'
import { rt } from '../store.js'

// Softboxes reflected in the steel, plus one shadow-casting key. The whole environment turns
// with the timeline, and that is what makes highlights travel along chamfers and bezel teeth.
export function Studio({ lite }) {
  const key = useRef()
  const rim = useRef()
  const behind = useRef()
  const cavity = useRef()
  const scene = useThree((s) => s.scene)

  const pose = useRef('')
  const turn = useRef(-1)

  const lit = useRef(0)

  useFrame(({ clock, camera }, delta) => {
    const f = rt.frame
    if (!f) return
    // The light never moves, so its shadow is redrawn only when a part has: every beat of the seconds hand on
    // a computer, once a second on a phone.
    const n = rt.nodes
    const now = [rt.explode, rt.curl, rt.crown, rt.strap, n?.Bezel_Assembly.rotation.z].map((v) => (v ?? 0).toFixed(4)).join() + Math.floor(clock.elapsedTime * (lite ? 1 : 8)) + Math.floor(shownTime() / (lite ? 6e4 : 5e3))
    key.current.shadow.autoUpdate = false
    if (now !== pose.current || !rt.warm) key.current.shadow.needsUpdate = true
    pose.current = now
    // the lights come up once everything is loaded, not while the loading screen still hides them
    if (rt.warm) lit.current += Math.min(delta, 0.05)
    const reveal = rt.snap ? 1 : Math.min(lit.current / 1.1, 1)
    const arrive = 1 - (1 - reveal) ** 3
    const day = f.studio * arrive * (1 - rt.lume)
    // in lume mode about 8% of the studio stays on, enough to trace the bezel teeth and case
    scene.environmentIntensity = 0.95 * (day * (1 - 0.3 * rt.deep) + 0.08 * rt.lume)
    scene.environmentRotation.set(0.05, f.sweep + (1 - arrive) * -2.6, 0)
    key.current.intensity = 2.3 * day * (1 - 0.4 * rt.deep)
    // the display back gets its own light, only while the camera is behind the watch
    const facing = THREE.MathUtils.smoothstep(-camera.position.z, 0, 6)
    behind.current.intensity = 2.6 * day * facing
    cavity.current.intensity = 0.95 * day * facing
    // the rotor never stops, so its shadow is redrawn ten times a second instead of on every frame
    const beat = Math.floor(clock.elapsedTime * 10)
    behind.current.shadow.autoUpdate = false
    if (!rt.warm || (facing > 0.01 && beat !== turn.current)) behind.current.shadow.needsUpdate = true
    turn.current = beat
    rim.current.intensity = 5 * rt.deep * (1 - 0.9 * rt.lume)
  })

  return (
    <>
      <directionalLight ref={key} position={[-4.5, 6.5, 8]} castShadow shadow-mapSize={lite ? 1024 : 2048} shadow-bias={-0.0004} shadow-normalBias={0.012} shadow-radius={3}>
        <orthographicCamera attach="shadow-camera" args={[-5, 5, 5, -5, 1, 22]} />
      </directionalLight>
      <directionalLight ref={behind} position={[4.6, 5.6, -6.4]} intensity={0} castShadow shadow-mapSize={lite ? 512 : 1024} shadow-bias={-0.0003} shadow-normalBias={0.004} shadow-radius={2}>
        <orthographicCamera attach="shadow-camera" args={[-2.6, 2.6, 2.6, -2.6, 1, 16]} />
      </directionalLight>
      {/* short-range bounce inside the caliber, so pockets read as metal and not as black */}
      <pointLight ref={cavity} position={[0.35, 0.45, -1.35]} color="#f4efe6" intensity={0} distance={2.3} decay={1.5} />
      <pointLight ref={rim} position={[-2.5, 5, -4.5]} color="#6fb8a6" intensity={0} decay={1.6} />
      <Environment resolution={lite ? 256 : 512} frames={1}>
        <color attach="background" args={['#050607']} />
        <Lightformer form="rect" intensity={5.5} position={[-6, 7, 5]} scale={[7, 5, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={2.6} position={[8, 2, 3]} scale={[2, 11, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={7} position={[0, 9, -4]} scale={[14, 1.2, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.5} position={[-9, -2, 0]} scale={[1.4, 9, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.9} position={[2, -8, 6]} scale={[9, 3, 1]} target={[0, 0, 0]} color="#bcd6d2" />
        <Lightformer form="rect" intensity={4} position={[7, 5, -7]} scale={[5, 4, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={2.2} position={[-7, 1, -8]} scale={[3, 8, 1]} target={[0, 0, 0]} />
        <Lightformer form="ring" intensity={1.4} position={[1.5, 3, 11]} scale={2.2} target={[0, 0, 0]} />
      </Environment>
    </>
  )
}

const backdropVertex = 'void main(){ gl_Position = vec4(position.xy, .99999, 1.); }'
const backdropFragment = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec3 col = vec3(.0092, .0111, .0130); // reads as #07090B after tone mapping
  col += (hash(gl_FragCoord.xy) - .5) * .0012; // a little grain stops banding
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export function Backdrop() {
  return (
    <mesh frustumCulled={false} renderOrder={-10}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial vertexShader={backdropVertex} fragmentShader={backdropFragment} depthWrite={false} depthTest={false} />
    </mesh>
  )
}
