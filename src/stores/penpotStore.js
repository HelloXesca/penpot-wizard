import { atom } from 'nanostores';
import { PluginMessageType } from '@/types/types';
import { isFromPluginHost } from '@/utils/messageSource';

// Initialize theme from URL parameters
const getInitialTheme = () => {
  const urlParams = new URLSearchParams(window.location.search);
  const themeParam = urlParams.get('theme');
  return (themeParam === 'dark' || themeParam === 'light') ? themeParam : 'light';
};

// Create the penpot theme atom
export const $penpotTheme = atom(getInitialTheme());

// Listen for theme change messages from Penpot app
// Only from the plugin host, and only the two themes Penpot has (PYA VULN-010).
window.addEventListener('message', (event) => {
  if (!isFromPluginHost(event)) return;
  const { type, payload } = event.data ?? {};
  if (type === PluginMessageType.THEME_CHANGE && (payload?.theme === 'dark' || payload?.theme === 'light')) {
    $penpotTheme.set(payload.theme);
  }
});

