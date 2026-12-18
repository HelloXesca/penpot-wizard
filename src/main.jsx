import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './index.css'
import App from '@/App.jsx'
// Import the store to initialize it
import './stores/penpotStore'
import { initializeAgents } from '@/stores/agentsStore'
import { initializeTools } from '@/stores/toolsStore'
import { $selectedLanguageModel, $isConnected } from '@/stores/settingsStore'

// Set up subscriptions for tools and director agents initialization
$isConnected.subscribe(async (newValue) => {
  if (newValue) {
    await initializeTools()
    initializeAgents();

    $selectedLanguageModel.subscribe((newValue, oldValue) => {
      if (newValue !== oldValue) {
        initializeAgents();
      }
    });
  }
});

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
