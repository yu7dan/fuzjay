import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import './styles/tokens.css'
import './styles/layout.css'
import './styles/project.css'
import './styles/adaptive.css'
import './styles/app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { bridge } from './data/bridge'
import { applyTheme } from './data/theme'
import { MainWindow } from './shell/main-window'
import { PopoverWindow } from './shell/popover-window'

const view = location.hash.replace('#', '') === 'popover' ? 'popover' : 'main'
document.documentElement.classList.add(bridge.platform, view)
applyTheme()

const root = document.getElementById('root')
if (root !== null) createRoot(root).render(<StrictMode>{view === 'popover' ? <PopoverWindow /> : <MainWindow />}</StrictMode>)
