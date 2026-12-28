// The part of the screen the bars and text panels leave free, so the camera can centre the watch in it.
const query = matchMedia('(max-width: 820px) and (orientation: portrait)')
export const isPhone = () => query.matches

export const free = { top: 56, bottom: innerHeight, footer: 70 }

const el = (s) => document.querySelector(s)
const high = (e) => e?.offsetHeight ?? 0

export function measure({ chapter, mode, atEnd }) {
  const phone = isPhone()
  const nav = high(el('.nav'))
  const specs = high(el('.telemetry'))
  const dock = high(el(phone ? '.tools' : '.dock'))
  const panel = document.querySelectorAll('[data-panel]')[chapter]
  const onTop = panel?.classList.contains(phone ? 'last' : 'compact')
  const explore = mode === 'explore'
  // the top of the text panel is only a fade, so the watch may sit over it
  const text = explore ? 0 : high(panel) - (phone ? (onTop ? 12 : 44) : 0)
  const footer = explore || atEnd || chapter === 4 ? dock : specs
  free.footer = footer
  // the shade behind the phone text stays put while one chapter's words fade into the next
  if (phone) document.documentElement.style.setProperty('--shade', `${explore || atEnd || onTop ? 0 : text + 44}px`)
  free.top = nav + (onTop ? text : 0)
  free.bottom = innerHeight - footer - (onTop ? 0 : text)
}

export function watchFrame(store) {
  const update = () => measure(store.getState())
  const seen = new ResizeObserver(update)
  document.querySelectorAll('.nav, .telemetry, .dock, .tools, [data-panel]').forEach((e) => seen.observe(e))
  addEventListener('resize', update)
  // reading sizes forces a layout, so only do it when a panel or bar can actually have changed
  const off = store.subscribe((s, was) => (s.chapter !== was.chapter || s.mode !== was.mode || s.atEnd !== was.atEnd) && update())
  update()
  return () => (seen.disconnect(), removeEventListener('resize', update), off())
}
