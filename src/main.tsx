import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';

// Register Service Worker for offline-first boot & automatic background updates
registerSW({
  immediate: true,
  onOfflineReady() {
    console.info("D'alli luxe ready for offline use.");
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
