import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { shortNameOf } from '../config';
import { usePortal } from '../lib/portal-context';
import { date } from '../lib/format';
import { NATIONAL_URL, SOURCE_CODE_URL } from '../lib/links';
import { REGION_NAMES } from '../lib/words';
import TopBar from './TopBar';

/** The wordmark's second half: what the site is, after the place's name. */
export const BRAND_SUFFIX = 'Open Budget';

export function Masthead() {
  const { config } = usePortal();
  const { pathname, hash } = useLocation();
  const hasOffices = !!(config.scope.offices?.length || config.scope.districts?.length);
  const nav = [
    { to: '/', hash: '', label: '2027 projects' },
    ...(config.barangays?.length ? [{ to: '/', hash: '#barangays', label: 'By barangay' }] : []),
    ...(hasOffices ? [{ to: '/', hash: '#offices', label: 'Public works offices' }] : []),
    { to: '/gaa', hash: '', label: 'Past budgets' },
  ];
  const hashes = nav.map((n) => n.hash).filter(Boolean);
  const region = config.scope.places?.[0]?.region;
  return (
    <>
      {config.buildYourOwnStrip !== false && (
        <a className="build-strip" href={SOURCE_CODE_URL} target="_blank" rel="noopener">
          <span>Create your own transparency portal</span>
          <span className="build-strip-url">{SOURCE_CODE_URL.replace(/^https:\/\//, '')} ↗</span>
        </a>
      )}
      <header className="site-header">
        <TopBar />
        <div className="subbar">
          <div className="page subbar-inner">
            <nav className="crumbs-nav" aria-label="You are here">
              <a href="/">Philippines</a>
              {region && <><span aria-hidden="true">›</span><a href={`/?region=${encodeURIComponent(region)}`}>{REGION_NAMES[region] ?? region}</a></>}
              <span aria-hidden="true">›</span>
              <Link to="/" aria-current="page" onClick={() => pathname === '/' && window.scrollTo(0, 0)}>{config.name}</Link>
            </nav>
            <nav className="tabs" aria-label="Sections">
              {nav.map((n) => {
                const active = pathname === n.to && (n.hash ? hash === n.hash : !hashes.includes(hash));
                return (
                  <Link
                    key={n.label}
                    to={{ pathname: n.to, hash: n.hash }}
                    className={active ? 'active' : undefined}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => !n.hash && pathname === n.to && window.scrollTo(0, 0)}
                  >
                    {n.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      </header>
    </>
  );
}

export function Footer() {
  const { config, scope, client } = usePortal();
  const meta = scope.status === 'ready' ? scope.value.meta : null;
  const operator = config.operator.url ? (
    <a href={config.operator.url} target="_blank" rel="noopener">{config.operator.name}</a>
  ) : (
    config.operator.name
  );
  return (
    <footer className="footer">
      <div className="page footer-inner">
        <div className="footer-top">
          <div>
            <p className="footer-brand">{shortNameOf(config)} {BRAND_SUFFIX}</p>
            <p className="muted">
              An independent citizens’ site run by {operator}
              {config.operator.email && <> · <a href={`mailto:${config.operator.email}`}>{config.operator.email}</a></>}.
              Not an official site of {config.name}.
            </p>
          </div>
          <ul className="footer-links">
            <li><a href={`${client.base}/docs`} target="_blank" rel="noopener">Where the data comes from: BetterGov.ph ↗</a></li>
            <li><a href={NATIONAL_URL} target="_blank" rel="noopener">Projects across the Philippines ↗</a></li>
            <li><a href={SOURCE_CODE_URL} target="_blank" rel="noopener">Source code ↗</a></li>
          </ul>
        </div>
        {meta && <p className="footer-notice">{meta.notice}</p>}
        <p className="footer-source">
          Source: the President’s 2027 budget proposal (NEP) and the House-approved version (House Bill 10858), via BetterGov.ph
          {meta && <> · data updated {date(meta.built_at)}</>}
        </p>
      </div>
    </footer>
  );
}

export function PageHead({ eyebrow, title, children }: { eyebrow: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      {children && <div className="lede">{children}</div>}
    </div>
  );
}

