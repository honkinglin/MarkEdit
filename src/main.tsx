import React, { Profiler } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { getSavedLocale, loadLocale } from './i18n';
import './styles.css';

// A saved non-English language loads its strings before the first render.
void loadLocale(getSavedLocale()).finally(() =>
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      {import.meta.env.DEV && new URLSearchParams(window.location.search).has('profile') ? (
        <Profiler
          id="workspace"
          onRender={(_id, phase, actualDuration) =>
            console.info(
              '[MarkEdit profile]',
              JSON.stringify({ phase, renderMs: Number(actualDuration.toFixed(2)) }),
            )
          }
        >
          <App />
        </Profiler>
      ) : (
        <App />
      )}
    </React.StrictMode>,
  ),
);

// Visit counts are optional: they load last, and a blocker or no network is fine.
void import('@vercel/analytics')
  .then(({ inject }) => inject({ framework: 'react' }))
  .catch(() => undefined);
