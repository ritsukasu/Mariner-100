import { useState } from 'react'
import { BEZELS, DIALS, isFree, useStore } from '../store.js'
import { CHAPTERS } from '../timeline/keyframes.js'
import { scrollToProgress } from '../timeline/useScrollProgress.js'

const { getState, setState } = useStore
const toggleLume = () => setState((s) => ({ lume: !s.lume }))
const toggleMode = () => setState((s) => (s.mode === 'explore' ? { mode: 'story', explode: 0 } : { mode: 'explore', explode: s.atEnd ? s.explode : 0 }))

export function Nav() {
  const { lume, mode } = useStore()
  return (
    <header className="nav">
      <button className="badge" onClick={() => (setState({ mode: 'story', explode: 0 }), scrollToProgress(0))}>Mariner 100</button>
      <div className="nav-actions">
        <button aria-pressed={lume} onClick={toggleLume}>Lume</button>
        <button aria-pressed={mode === 'explore'} onClick={toggleMode}>{mode === 'explore' ? 'Back to story' : 'Playground'}</button>
      </div>
    </header>
  )
}

// Scrolling is a descent, so progress is read as depth: 0 at the surface, 200 m at the end.
export function DepthGauge() {
  const mode = useStore((s) => s.mode)
  const chapter = useStore((s) => s.chapter)
  return (
    <nav className="gauge" aria-label="Chapters" data-hidden={mode === 'explore'}>
      <div className="gauge-scale">
        {CHAPTERS.map((c, i) => (
          <button key={c.id} style={{ top: `${c.from * 100}%` }} aria-current={i === chapter ? 'step' : undefined}
            onClick={() => scrollToProgress(i === 0 ? 0 : i === 4 ? 1 : c.from + (c.to - c.from) * 0.45)}>
            <span>{c.name}</span>
          </button>
        ))}
        <div id="gauge-marker"><output id="gauge-depth">0 m</output></div>
      </div>
    </nav>
  )
}

const SPECS = [
  [['Case', '50.2 × 43.8 × 11 mm'], ['Steel', '316L'], ['Lug width', '22 mm'], ['Water resistance', '200 m']],
  [['Bezel', 'Unidirectional'], ['Click', '120 × 3°'], ['Insert', 'Anodized aluminum'], ['Teeth', '120']],
  [['Movement', 'Automatic, 24 jewels'], ['Rate', '28,800 vph'], ['Reserve', '41 hours'], ['Layers', '8']],
  [['Water resistance', '200 m, 20 bar'], ['Crown', 'Screw-down'], ['Back', 'Sapphire, 6 screws'], ['Gasket', '33.2 mm']],
]

export function Telemetry() {
  const chapter = useStore((s) => s.chapter)
  const hidden = useStore((s) => isFree(s) || s.chapter === 4)
  const rows = SPECS[Math.min(chapter, 3)]
  return (
    <dl className="telemetry" data-hidden={hidden}>
      {rows.map(([k, v]) => (
        <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
      ))}
    </dl>
  )
}

// Phones show three figures under the copy instead of the full spec strip.
const Facts = ({ rows }) => (
  <dl className="facts">
    {rows.map(([k, v]) => (
      <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
    ))}
  </dl>
)

export const Steps = () => (
  <div className="steps" aria-hidden="true">{CHAPTERS.map((c) => <i key={c.id} />)}</div>
)

export function Story() {
  return (
    <main>
      <section style={{ height: '180vh' }}>
        <div data-panel>
          <h1>Mariner 100</h1>
          <p className="long">An automatic dive watch in stainless steel, modeled in Blender. Scroll to take it apart.</p>
          <p className="short">A 200 m automatic dive watch. Scroll to take it apart.</p>
          <Facts rows={[['Case', '43.8 mm'], ['Jewels', '24'], ['Reserve', '41 hr']]} />
        </div>
      </section>
      <section style={{ height: '180vh' }}>
        <div data-panel>
          <h2>120 clicks, one direction</h2>
          <p className="long">Line the triangle up with the minute hand as you go down. The bezel only turns one way, so a knock can never add time to your dive.</p>
          <p className="short">It only turns one way, so a knock can never add time to your dive.</p>
          <Facts rows={[['Teeth', '120'], ['Per click', '3°'], ['Insert', 'Aluminum']]} />
        </div>
      </section>
      <section style={{ height: '225vh' }}>
        <div data-panel className="compact">
          <h2>Eight layers</h2>
        </div>
      </section>
      <section style={{ height: '180vh' }}>
        <div data-panel>
          <h2>Sealed to 200 m</h2>
          <p className="long">The crown is threaded and six screws hold the back. Both close on a gasket, with a sapphire window onto the caliber.</p>
          <p className="short">The crown screws down and six screws seal the back.</p>
          <Facts rows={[['Crown', '48 ridges'], ['Back', 'Sapphire'], ['Gasket', '33.2 mm']]} />
        </div>
      </section>
      <section style={{ height: '235vh' }}>
        <div data-panel className="compact last">
          <h2>Inspection</h2>
          <p className="long">Drag to rotate. Drag the bezel to turn it.</p>
          <p className="short">Drag to rotate it, or turn the bezel.</p>
        </div>
      </section>
    </main>
  )
}

function Swatches({ name, options, value, pick }) {
  return (
    <div role="group" aria-label={`${name} color`}>
      <span>{name}</span>
      {Object.entries(options).map(([id, c]) => (
        <button key={id} aria-label={c.label} title={c.label} aria-pressed={value === id} onClick={() => pick(id)}
          style={{ '--c': c.second ? `linear-gradient(180deg, ${c.color} 50%, ${c.second} 50%)` : c.color }} />
      ))}
    </div>
  )
}

// a burst of single clicks, so ten clicks sound and look like ten ratchet steps
const click = (n) => {
  for (let i = 0; i < n; i++) setTimeout(() => setState((v) => ({ clicks: v.clicks + 1 })), i * 55)
}

const TOOLS = ['Layers', 'Bezel', 'Dial', 'More']

// Phones get one tool at a time: tabs under the thumb, a single row of controls above them.
export function Tools() {
  const s = useStore()
  const [tab, setTab] = useState('Layers')
  const open = isFree(s)
  const colors = (options, value, key) => (
    <>
      <div className="chips" role="group" aria-label={`${tab} color`}>
        {Object.entries(options).map(([id, c]) => (
          <button key={id} aria-label={c.label} aria-pressed={value === id} onClick={() => setState({ [key]: id })}
            style={{ '--c': c.second ? `linear-gradient(180deg, ${c.color} 50%, ${c.second} 50%)` : c.color }} />
        ))}
      </div>
      {key === 'dial' && <output>{options[value].label}</output>}
    </>
  )
  return (
    <aside className="tools" data-open={open} inert={!open} aria-label="Playground controls">
      <div className="tool">
        {tab === 'Layers' && (
          <>
            <input aria-label="Pull the layers apart" type="range" min="0" max="100" value={Math.round(s.explode * 100)} style={{ '--v': `${s.explode * 100}%` }}
              onChange={(e) => setState({ explode: e.target.value / 100 })} />
            <button className="act" onClick={() => setState({ explode: s.explode > 0.5 ? 0 : 1 })}>{s.explode > 0.5 ? 'Close' : 'Open'}</button>
          </>
        )}
        {tab === 'Bezel' && <>{colors(BEZELS, s.bezel, 'bezel')}<button className="act" onClick={() => click(10)}>Turn</button></>}
        {tab === 'Dial' && colors(DIALS, s.dial, 'dial')}
        {tab === 'More' && (
          <>
            <button className="act" aria-pressed={s.lume} onClick={toggleLume}>Lume</button>
            <button className="act" aria-pressed={s.crownOut} onClick={() => setState({ crownOut: !s.crownOut })}>Crown</button>
            <button className="act" aria-pressed={s.sound} onClick={() => setState({ sound: !s.sound })}>Sound</button>
          </>
        )}
      </div>
      <div className="tabs" role="group" aria-label="Tools">
        {TOOLS.map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}
      </div>
    </aside>
  )
}

export function Dock() {
  const s = useStore()
  const open = isFree(s)
  return (
    <aside className="dock" data-open={open} inert={!open} aria-label="Playground controls">
      <div className="seg" role="group" aria-label="View">
        <button aria-pressed={s.mode === 'story'} onClick={() => setState({ mode: 'story' })}>Story</button>
        <button aria-pressed={s.mode === 'explore'} onClick={() => setState({ mode: 'explore' })}>Explore</button>
      </div>
      <label className="slide" htmlFor="explode">
        <span>Explode</span>
        <input id="explode" type="range" min="0" max="100" value={Math.round(s.explode * 100)} style={{ '--v': `${s.explode * 100}%` }}
          onChange={(e) => setState({ explode: e.target.value / 100 })} />
        <output htmlFor="explode">{Math.round(s.explode * 100)}%</output>
      </label>
      <div className="seg" role="group" aria-label="Bezel and crown">
        <button onClick={() => click(1)} aria-label="Turn bezel one click">Bezel +1</button>
        <button onClick={() => click(10)} aria-label="Turn bezel ten clicks">+10</button>
        <button aria-pressed={s.crownOut} onClick={() => setState({ crownOut: !s.crownOut })}>Crown</button>
      </div>
      <div className="swatches">
        <Swatches name="Bezel" options={BEZELS} value={s.bezel} pick={(bezel) => setState({ bezel })} />
        <Swatches name="Dial" options={DIALS} value={s.dial} pick={(dial) => setState({ dial })} />
      </div>
      <div className="seg">
        <button aria-pressed={s.lume} onClick={toggleLume}>Night lume</button>
        <button aria-pressed={s.sound} onClick={() => setState({ sound: !getState().sound })}>Sound</button>
      </div>
    </aside>
  )
}
