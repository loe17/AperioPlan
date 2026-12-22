import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { SessionProvider } from './session';
import { ToastProvider } from './components/ui';
import { PromptProvider } from './components/PromptModal';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <PromptProvider>
          <SessionProvider>
            <App />
          </SessionProvider>
        </PromptProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
