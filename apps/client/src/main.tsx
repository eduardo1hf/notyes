import { createRoot } from 'react-dom/client';
import { App } from './App';
import { unlockAudio } from './world/sound';
import './styles.css';

// O navegador só libera áudio depois de um gesto do usuário.
for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, unlockAudio, { capture: true });

createRoot(document.getElementById('root')!).render(<App />);
