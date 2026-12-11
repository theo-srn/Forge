import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { flushMirror, initStore } from './lib/store';
import './styles.css';

void initStore();

// La copie de secours est mise à jour dès que l'appli passe en arrière-plan ou se ferme.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushMirror();
});
window.addEventListener('pagehide', flushMirror);

// iOS : après la fermeture du clavier, la page peut rester décalée vers le haut.
document.addEventListener('focusout', () => {
  setTimeout(() => {
    const el = document.activeElement;
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) window.scrollTo(0, 0);
  }, 80);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
