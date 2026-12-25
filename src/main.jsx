import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/archivo';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { I18nProvider } from './lib/i18n.jsx';
import { getClientLanguage } from './lib/i18n.js';
import App from './App.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </React.StrictMode>,
);

// PWA: register the app-shell service worker in production builds only.
const SW_TEXT = {
  fr: {
    message: 'Une nouvelle version de NOYAU est prête.',
    reload: 'Recharger pour mettre à jour',
    later: 'Plus tard',
    busy: 'Mise à jour…',
  },
  en: {
    message: 'A new version of NOYAU is ready.',
    reload: 'Reload to update',
    later: 'Later',
    busy: 'Updating…',
  },
};

let reloadWhenActivated = false;

function showUpdateBanner(registration) {
  if (document.querySelector('.sw-update-banner')) return;
  const text = SW_TEXT[getClientLanguage()] || SW_TEXT.fr;
  const banner = document.createElement('div');
  banner.className = 'sw-update-banner';
  banner.setAttribute('role', 'status');

  const message = document.createElement('span');
  message.className = 'sw-update-banner-text';
  message.textContent = text.message;

  const reload = document.createElement('button');
  reload.type = 'button';
  reload.className = 'btn btn-primary btn-sm sw-update-reload';
  reload.textContent = text.reload;
  reload.addEventListener('click', () => {
    reload.disabled = true;
    reload.textContent = text.busy;
    const waiting = registration.waiting;
    if (waiting) {
      reloadWhenActivated = true;
      waiting.postMessage('skip-waiting');
    } else {
      window.location.reload();
    }
  });

  const later = document.createElement('button');
  later.type = 'button';
  later.className = 'btn btn-ghost btn-sm sw-update-later';
  later.textContent = text.later;
  later.addEventListener('click', () => banner.remove());

  banner.append(message, reload, later);
  document.body.appendChild(banner);
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!reloadWhenActivated) return;
    reloadWhenActivated = false;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).then((registration) => {
      const trackWaiting = () => {
        // A waiting worker only means "new version ready" when an older one controls the page.
        if (registration.waiting && navigator.serviceWorker.controller) showUpdateBanner(registration);
      };
      trackWaiting();
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBanner(registration);
          }
        });
      });
    }).catch(() => {
      // Offline shell is optional; the app keeps working online.
    });
  });
}
