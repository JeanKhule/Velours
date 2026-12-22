import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/archivo/wdth-italic.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource-variable/fraunces/soft-italic.css'
import '@fontsource/jost/latin-400.css'
import '@fontsource/jost/latin-500.css'
import '@fontsource/pinyon-script/latin-400.css'
import './theme.css'
import './sensuel.css'
import { applyStyle } from './look'
import App, { bridgeOnly } from './App'

// Warm touch: the bloom of light starts exactly where the finger lands.
addEventListener('pointerdown', (e) => {
  const el = (e.target as Element).closest?.('button')
  if (!el) return
  const r = el.getBoundingClientRect()
  el.style.setProperty('--x', `${e.clientX - r.left}px`)
  el.style.setProperty('--y', `${e.clientY - r.top}px`)
})

applyStyle()

createRoot(document.getElementById('root')!).render(<App />)

if ('serviceWorker' in navigator && import.meta.env.PROD && !bridgeOnly) navigator.serviceWorker.register('./sw.js')
