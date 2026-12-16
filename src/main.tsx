import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import './screens.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// iOS Safari ignores user-scalable=no. Block pinch-zoom on the poker table only, where a stray
// two-finger touch would otherwise zoom the game mid-hand; menus and lessons stay zoomable.
document.addEventListener(
  'gesturestart',
  (e) => {
    if ((e.target as Element | null)?.closest?.('.table-screen')) e.preventDefault();
  },
  { passive: false },
);

// Offline support (production only).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* offline support unavailable */
    });
  });
}
