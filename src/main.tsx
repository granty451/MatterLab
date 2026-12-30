import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/spline-sans-mono/wght.css'
import './ui/style.css'
import { App } from './ui/App'

// Holding a finger on a picture is how you spray, drag and draw. Phones also take it as "select this text" and turn the page blue, so stop that here, once for every screen.
document.addEventListener('touchstart', e => {
  if (!(e.target as Element).closest?.('canvas,.pad [role=img]')) return
  e.preventDefault(); const typing = document.activeElement; if (typing instanceof HTMLInputElement) typing.blur()
}, { passive: false })

createRoot(document.getElementById('root')!).render(<App />)
