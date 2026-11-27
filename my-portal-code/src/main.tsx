import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import PortalProvider from './components/PortalProvider';
import { cityConfig, overrideConfig, slugOf } from './cities';
import type { PortalConfig } from './config';
import { loadNational } from './national/data';
import NationalPage from './national/NationalPage';
import './styles/theme.css';
import './styles/app.css';

const { pathname, search, hash } = window.location;

// Links from when Mandaluyong was the whole site land on Mandaluyong's pages.
if (/^\/(projects\/|gaa\/?$|about\/?$)/.test(pathname)) {
  window.location.replace(`/mandaluyong${pathname}${search}${hash}`);
} else {
  const root = createRoot(document.getElementById('root')!);
  const render = (node: ReactNode) => root.render(<StrictMode>{node}</StrictMode>);
  const slug = slugOf(pathname);

  const city = (config: PortalConfig) =>
    render(
      <BrowserRouter basename={`/${slug}`}>
        <PortalProvider config={config}>
          <App />
        </PortalProvider>
      </BrowserRouter>,
    );

  const missing = (why: string) =>
    render(
      <main className="page main">
        <p className="state">
          {why} <a href="/">See the map of the Philippines</a>
        </p>
      </main>,
    );

  if (!slug) {
    render(
      <BrowserRouter>
        <NationalPage />
      </BrowserRouter>,
    );
  } else if (overrideConfig(slug)) {
    city(overrideConfig(slug)!);
  } else {
    render(<main className="page main"><div className="state" role="status"><span className="spinner" aria-hidden="true" /> Loading…</div></main>);
    loadNational().then(
      (data) => {
        const c = data.cities.find((x) => x.slug === slug);
        if (c) city(cityConfig(c));
        else missing('There is no city at this address.');
      },
      (e: Error) => missing(e.message),
    );
  }
}
