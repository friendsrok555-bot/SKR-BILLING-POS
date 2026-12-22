import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { PosStoreProvider } from './contexts/PosStoreContext.tsx';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore registration failures in restricted sandboxed frames
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider>
      <PosStoreProvider>
        <App />
      </PosStoreProvider>
    </ThemeProvider>
  </ErrorBoundary>,
);
