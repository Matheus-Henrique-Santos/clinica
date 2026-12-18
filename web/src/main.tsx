import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Imported here, not from index.css: inside it the bundler keeps the font paths unresolved.
import '@fontsource-variable/plus-jakarta-sans'
import './index.css';
import App from './App.tsx';
import { applyTheme, useThemeStore, watchSystemTheme } from './store/themeStore';

applyTheme(useThemeStore.getState().preference);
watchSystemTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
