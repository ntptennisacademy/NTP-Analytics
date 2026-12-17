
import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fortawesome/fontawesome-free/css/all.min.css';
import './styles.css';
import { MotionConfig } from 'motion/react';
import App from './App';
import { PwaInstallProvider } from './pwaInstall';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Installation remains optional if a browser blocks service workers.
    });
  });
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <PwaInstallProvider>
      <MotionConfig reducedMotion="user"><App /></MotionConfig>
    </PwaInstallProvider>
  </React.StrictMode>
);
