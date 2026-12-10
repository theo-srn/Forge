import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initStore, setPersistErrorHandler } from './lib/store';
import { toast } from './lib/toast';
import './styles.css';

let warned = false;
setPersistErrorHandler((err) => {
  console.error(err);
  if (!warned) toast("L'enregistrement sur ce téléphone a échoué", 'error');
  warned = true;
});

void initStore();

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
