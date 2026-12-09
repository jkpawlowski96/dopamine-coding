import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './fx.css';
import './hacker.css';
import './zen.css';
import { App } from './App';
import { applyTheme, applyVibe, initialTheme, initialVibe } from './theme';

applyTheme(initialTheme());
applyVibe(initialVibe());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
