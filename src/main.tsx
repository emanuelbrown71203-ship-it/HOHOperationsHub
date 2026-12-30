import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, MemoryRouter } from 'react-router-dom';
import { AppProvider } from './lib/app';
import App from './App';
import { ConfirmProvider } from './components/Confirm';
import { isDemo } from './lib/supabase';
import { captureTeamKey } from './lib/guest';
import { lockZoom } from './lib/noZoom';
import './styles.css';

// The team link carries a key (…/?team=KEY): remember it and tidy the address before the app reads it.
captureTeamKey();
lockZoom();

// The hosted demo page doesn't allow app paths in its address, so it keeps the current screen in memory.
const Router = isDemo ? MemoryRouter : HashRouter;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <AppProvider>
        <ConfirmProvider>
          <App />
        </ConfirmProvider>
      </AppProvider>
    </Router>
  </StrictMode>,
);
