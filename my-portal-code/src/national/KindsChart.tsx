/**
 * What the 2027 budget spends on most, by kind of project: one ranked bar per
 * kind, with its share of the total. Picking a kind shows its five biggest
 * projects; "View all" loads every project of that kind, with a search.
 */
import { useEffect, useMemo, useState } from 'react';
import { Bars } from '../components/Charts';
import { count, php, phpFull } from '../lib/format';
import type { Async } from '../lib/portal-context';
import { cleanTitle, REGION_NAMES } from '../lib/words';
import { loadKind, projectUrl, type Kind, type KindRow } from './data';

const PAGE = 50;

export default function KindsChart({ kinds, total }: { kinds: Kind[]; total: number }) {
  // Biggest first; "Other" (what the titles do not tell) goes last.
  const shown = [...kinds.filter((k) => k.key !== 'other'), ...kinds.filter((k) => k.key === 'other')];
  const [picked, setPicked] = useState(shown[0]?.key ?? '');
  const kind = kinds.find((k) => k.key === picked) ?? null;
  const share = (n: number) => (total ? Math.round((n / total) * 100) : 0);

  return (
    <>
      <div className="charts nkinds-chart">
        <Bars
          value={php}
          rows={shown.map((k, i) => ({
            key: k.key,
            label: <><span className={`nkind-rank${k.key === 'other' ? ' none' : ''}`}>{k.key === 'other' ? '' : i + 1}</span>{k.label}</>,
            sub: `${share(k.totals.house)}% of the total · ${count(k.totals.inHouse)} projects`,
            value: k.totals.house,
            active: picked === k.key,
            onPick: () => setPicked(k.key),
            actionLabel: 'See its projects',
            tip: (
              <>
                <strong>{k.label}</strong>
                <span className="tip-row"><span>Amount</span><span>{phpFull(k.totals.house)}</span></span>
                <span className="tip-row"><span>Share of the total</span><span>{share(k.totals.house)}%</span></span>
                <span className="tip-row"><span>Projects</span><span>{count(k.totals.inHouse)}</span></span>
                <span className="tip-hint">Click to see its projects</span>
              </>
            ),
          }))}
        />
        <p className="chart-note">Tap or click a kind to see its projects.</p>
      </div>
      {kind && <KindProjects key={kind.key} kind={kind} />}
    </>
  );
}

/** One kind's five biggest projects, and every one of them on request. */
function KindProjects({ kind }: { kind: Kind }) {
  const [all, setAll] = useState<Async<KindRow[]> | null>(null);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);

  const viewAll = () => {
    setAll({ status: 'loading' });
    loadKind(kind.key).then(
      (value) => setAll({ status: 'ready', value }),
      (error: Error) => setAll({ status: 'error', error }),
    );
  };

  const rows = all?.status === 'ready' ? all.value : null;
  const matches = useMemo(() => {
    if (!rows) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return rows;
    return rows.filter(([t, , , , r]) => {
      const hay = `${t} ${REGION_NAMES[r] ?? r}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [rows, q]);
  useEffect(() => { setShown(PAGE); }, [q]); // eslint-disable-line react-hooks/set-state-in-effect

  const item = ([t, h, d, id, r]: KindRow, i: number) => (
    <li key={`${d}:${id}`}>
      <span className="kp-rank num">{i + 1}</span>
      <span className="kp-main">
        <a href={projectUrl(d, id)} target="_blank" rel="noopener">{cleanTitle(t)}</a>
        {r && <span className="kp-region">{REGION_NAMES[r] ?? r}</span>}
      </span>
      <strong className="num">{php(h)}</strong>
    </li>
  );

  return (
    <div className="charts kprojects" aria-live="polite">
      <div className="kprojects-head">
        <h3 className="chart-h">{kind.label}: {rows ? `all ${count(rows.length)} projects` : 'the 5 biggest projects'}</h3>
        {rows && <button type="button" className="link-button" onClick={() => { setAll(null); setQ(''); }}>Show only the 5 biggest</button>}
      </div>

      {!rows && (
        <>
          <ol className="kp-list">
            {kind.top.slice(0, 5).map((p, i) => item([p.t, p.h ?? 0, p.d, p.id, p.r ?? ''], i))}
          </ol>
          <button type="button" className="button kp-all" onClick={viewAll} disabled={all?.status === 'loading'}>
            {all?.status === 'loading' ? 'Loading…' : `View all ${count(kind.totals.inHouse)} projects`}
          </button>
          {all?.status === 'error' && <p className="state state-error">{all.error.message} <button type="button" className="link-button" onClick={viewAll}>Try again</button></p>}
        </>
      )}

      {rows && (
        <>
          <label className="field kp-search">
            <span className="label">Search these projects</span>
            <input type="search" value={q} placeholder="A road, a town, a province, a region…" onChange={(e) => setQ(e.target.value)} />
          </label>
          {q && <p className="muted small">{count(matches.length)} of {count(rows.length)} match · {php(matches.reduce((a, m) => a + m[1], 0))}</p>}
          <ol className="kp-list">{matches.slice(0, shown).map(item)}</ol>
          {matches.length === 0 && <p className="state">No project matches. Try fewer words.</p>}
          {matches.length > shown && (
            <div className="more">
              <span className="muted">Showing {count(shown)} of {count(matches.length)}</span>
              <button type="button" className="button" onClick={() => setShown((n) => n + PAGE)}>Show {count(Math.min(PAGE, matches.length - shown))} more</button>
            </div>
          )}
        </>
      )}
      <p className="chart-note">Each project opens its page on budget.bettergov.ph, with the official document it is listed in.</p>
    </div>
  );
}
