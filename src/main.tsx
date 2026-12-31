import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD && !('ledgerDesktop' in window)) {
    registerSW({
      immediate: true,
      onRegisterError() {
        // Silently ignore registration errors inside restricted preview iframes.
      },
    });
  } else {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) {
        void reg.unregister();
      }
    }).catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(<App />);
