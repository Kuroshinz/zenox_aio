import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';
import { initializeFitnessDeviceStorage } from './services/fitnessDeviceStorage';

const isNativeShell = Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());

if (import.meta.env.PROD && !isNativeShell && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(({ active }) => {
      const visited = performance.getEntriesByType('resource').flatMap(({ name }) => {
        const url = new URL(name, window.location.href);
        return url.origin === window.location.origin && url.pathname.startsWith('/assets/') ? [url.href] : [];
      });
      active?.postMessage({ type: 'CACHE_VISITED_ASSETS', urls: visited });
    }).catch(() => undefined);
  });
}

void initializeFitnessDeviceStorage().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
});
