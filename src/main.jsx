import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './index.css'
import App from '@/App.jsx'
// Import the store to initialize it
import './stores/penpotStore'
import { initializeAgents } from '@/stores/agentsStore'
import { initializeTools } from '@/stores/toolsStore'
import { $isConnected } from '@/stores/settingsStore'
import { readFileSkills } from '@/stores/fileSkillsStore'
import { initCanvasSelection } from '@/stores/canvasSelectionStore'
import { checkRecord } from '@/stores/dsMoveStore'
import { initUsageStore } from '@/stores/usageStore'
import { initRagWarmUp } from '@/utils/ragWarmUp'

// Set up tools and agents once setup is complete. Agents pick their model per call (SRS-7), so a
// change of model or level needs no rebuild.
$isConnected.subscribe(async (newValue) => {
  if (newValue) {
    await initializeTools()
    initializeAgents();
  }
});

// SRS-8 FR-5.2: read the open file's skills when the plugin opens.
readFileSkills();

// SRS-12 FR-1.2: listen for the selection in Penpot and ask for the current one.
initCanvasSelection();
initUsageStore(); // SRS-14 FR-6.2
initRagWarmUp(); // SRS-34 FR-7.4
checkRecord(); // SRS-25 FR-5.16: an interrupted move is said when the plugin opens

// Dev-only E2E seeding. MODE is replaced at build time, so outside e2e this is `if (false)`
// and the dynamic import (and the VITE_E2E_* variables) are dropped from the bundle.
if (import.meta.env.MODE === 'e2e') {
  const { seedE2ESettings } = await import('./e2e/seedE2E.js');
  seedE2ESettings();
  const { mountE2EPanel } = await import('./e2e/mountPanel.jsx');
  mountE2EPanel();
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
