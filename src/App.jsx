import { Component, useEffect } from 'react'
import { useStore } from './store.js'
import { Experience } from './scene/Experience.jsx'
import { CalloutLayer } from './scene/Callouts.jsx'
import { watchFrame } from './lib/frame.js'
import { useScrollProgress } from './timeline/useScrollProgress.js'
import { DepthGauge, Dock, Nav, Steps, Story, Telemetry, Tools } from './ui/Interface.jsx'

class Stage extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return <p className="no-gl">The 3D view needs WebGL 2, which this browser has turned off. Turn on hardware acceleration and reload.</p>
  }
}

export default function App() {
  const ready = useStore((s) => s.ready)
  useScrollProgress()
  useEffect(() => watchFrame(useStore), [])
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && useStore.setState({ mode: 'story', explode: 0 })
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [])
  return (
    <>
      <div className="stage" data-ready={ready}>
        <Stage><Experience /></Stage>
      </div>
      {!ready && <p className="loading" role="status">Assembling the watch</p>}
      <div className="shade" aria-hidden="true" />
      <Story />
      <CalloutLayer />
      <Nav />
      <DepthGauge />
      <Telemetry />
      <Dock />
      <Steps />
      <Tools />
    </>
  )
}
