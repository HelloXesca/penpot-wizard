// E2E-only. Mounts the harness panel next to the app root. Imported from main.jsx only when
// import.meta.env.MODE === 'e2e'.
import { createRoot } from 'react-dom/client'
import E2EPanel from './E2EPanel.jsx'

export function mountE2EPanel() {
  const host = document.createElement('div')
  host.id = 'e2e-panel-root'
  document.body.appendChild(host)
  createRoot(host).render(<E2EPanel />)
}
