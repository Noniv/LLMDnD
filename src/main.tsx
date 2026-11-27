import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/theme.css';
import './ui/screens.css';
import './app/i18n';
import { App } from './app/App';
import { unlockAudio } from './app/sfx';

addEventListener('pointerdown', unlockAudio, { once: true });
addEventListener('contextmenu', (e) => {
  if (!(e.target as HTMLElement).closest('input,textarea')) e.preventDefault();
});

// wait for display fonts so the title never flashes in a fallback face
const fontsReady = Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 1200))]);
void fontsReady.then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
