/**
 * The site's top bar, the same on every page: the ₱ mark and the site's name,
 * which always lead back to the map of the Philippines, and a few links.
 */
import type { ReactNode } from 'react';

export const SITE_NAME = 'Philippines Open Budget';

function Mark() {
  return (
    <svg className="topbar-mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="var(--gold)" />
      <g fill="none" stroke="var(--accent-deep)" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 25.5V7h5.2a5.6 5.6 0 0 1 0 11.2H12" strokeWidth="3.4" />
        <path d="M7.5 11.2h17M7.5 14.6h17" strokeWidth="2" />
      </g>
    </svg>
  );
}

export default function TopBar({ children }: { children?: ReactNode }) {
  return (
    <div className="topbar">
      <div className="page topbar-inner">
        <a href="/" className="topbar-brand">
          <Mark />
          <span>Philippines <b>Open Budget</b></span>
        </a>
        {children && <nav className="topbar-links" aria-label="On this page">{children}</nav>}
      </div>
    </div>
  );
}
