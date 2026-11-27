/**
 * A city's main page, in reading order:
 * 1. the overview: how much the 2027 budget has for the city, in how many projects;
 * 2. at a glance: the map, the kinds of project and the biggest projects, following every filter;
 * 3. by barangay (when the config lists barangays): where they are, click to filter;
 * 4. every project, with filters, search and a CSV;
 * 5. the DPWH offices in scope, when there are any.
 *
 * One amount per project: the latest version of the 2027 budget (the
 * House-approved one). A project's own page shows both versions.
 * Words are for residents, not budget officers: see lib/words.ts.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import type { DatasetInfo } from '../api/types';
import { shortNameOf, type DatasetKey } from '../config';
import { Await, ReasonTags } from '../components/Bits';
import { Bars, ChartTabs } from '../components/Charts';
import OfficesSection from '../components/OfficesSection';
import ProjectMap from '../components/ProjectMap';
import { barangayName, NO_BARANGAY } from '../lib/barangay';
import { projectsCsv, downloadText } from '../lib/csv';
import { count, php, phpFull, plural } from '../lib/format';
import { usePortal } from '../lib/portal-context';
import type { ScopedProject, ScopeResult } from '../lib/scope';
import { useTip } from '../lib/use-tip';
import { useTitle } from '../lib/use-title';
import { BUDGET_NOTE, cleanTitle, KINDS, kindLabel, kindOf, officeWords, programWords, type Kind } from '../lib/words';

const PAGE = 100;

/** The amount shown everywhere: the latest version of the 2027 budget. */
const amount = (p: ScopedProject) => p.house_php ?? 0;
const total = (rows: readonly ScopedProject[]) => rows.reduce((a, p) => a + amount(p), 0);

type Sort = 'amount' | 'title';
const SORTS: Record<Sort, { label: string; cmp: (a: ScopedProject, b: ScopedProject) => number }> = {
  amount: { label: 'Biggest amount', cmp: (a, b) => amount(b) - amount(a) },
  title: { label: 'Name (A–Z)', cmp: (a, b) => a.title.localeCompare(b.title) },
};

export default function Home() {
  const { scope, overview, config } = usePortal();
  useTitle(`${shortNameOf(config)} Open Budget · 2027 projects`);
  const datasets = overview.status === 'ready' ? overview.value.data.datasets : [];
  return (
    <main className="page main">
      <Await state={scope} what="the projects">
        {(s) => <Projects scope={s} datasets={datasets} />}
      </Await>
    </main>
  );
}

type Filter = 'q' | 'program' | 'why' | 'office' | 'brgy' | 'kind';

function Projects({ scope }: { scope: ScopeResult; datasets: DatasetInfo[] }) {
  const { config, districts } = usePortal();
  const { hash } = useLocation();

  // #barangays, #offices and #projects links land on their section once it has rendered.
  useEffect(() => {
    if (!hash) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' });
  }, [hash, districts.status]);

  const name = shortNameOf(config);
  // Only projects with an amount in the latest version: one the House dropped has none.
  const all = useMemo(() => scope.projects.filter((p) => p.house_php != null), [scope.projects]);
  const hasBarangays = (config.barangays?.length ?? 0) > 0;
  const kinds = useMemo(() => new Map(all.map((p) => [p.key, kindOf(p.title, p.dataset, p.program)])), [all]);

  const [params, setParams] = useSearchParams();
  const f: Record<Filter, string> = {
    q: params.get('q') ?? '',
    program: params.get('program') ?? '',
    why: params.get('why') ?? '',
    office: params.get('office') ?? '',
    brgy: params.get('brgy') ?? '',
    kind: params.get('kind') ?? '',
  };
  const sort = (params.get('sort') as Sort) in SORTS ? (params.get('sort') as Sort) : 'amount';
  const [shown, setShown] = useState(PAGE);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
    setShown(PAGE);
  };
  const toggle = (key: Filter, value: string) => setParam(key, f[key] === value ? '' : value);
  const clearAll = () => { setParams(new URLSearchParams(), { replace: true }); setShown(PAGE); };

  const offices = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of all) if (p.office) n.set(p.office, (n.get(p.office) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en', { numeric: true }));
  }, [all]);
  const programs = useMemo(() => {
    const n = new Map<DatasetKey, number>();
    for (const p of all) n.set(p.dataset, (n.get(p.dataset) ?? 0) + 1);
    return [...n.entries()];
  }, [all]);

  const reasons = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of all) for (const r of p.reasons) seen.set(`${r.kind}:${r.label}`, r.kind === 'office' ? `Handled by ${officeWords(r.label)}` : `Title mentions ${r.label}`);
    return [...seen.entries()];
  }, [all]);

  const barangays = useMemo(() => barangayTally(all, (config.barangays ?? []).map(barangayName)), [all, config.barangays]);

  /** Every row passing every filter except those named, so a chart can count within the rest. */
  const without = useMemo(() => {
    const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
    return (...skip: Filter[]) => all.filter((p) => {
      const on = (k: Filter) => f[k] && !skip.includes(k);
      if (on('program') && p.dataset !== f.program) return false;
      if (on('why') && !p.reasons.some((r) => `${r.kind}:${r.label}` === f.why)) return false;
      if (on('office') && p.office !== f.office) return false;
      if (on('brgy') && (f.brgy === NO_BARANGAY ? p.barangays.length > 0 : !p.barangays.includes(f.brgy))) return false;
      if (on('kind') && kinds.get(p.key) !== f.kind) return false;
      if (words.length && !skip.includes('q')) {
        const hay = [p.title, p.program, p.pap, p.office, p.region, ...p.barangays, kindLabel(kinds.get(p.key) ?? '')].join(' ').toLowerCase();
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
  }, [all, kinds, f.q, f.program, f.why, f.office, f.brgy, f.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => without().sort((a, b) => SORTS[sort].cmp(a, b) || a.title.localeCompare(b.title)), [without, sort]);
  const narrowed = filtered.length !== all.length;
  const showReasons = reasons.length > 1;

  const pickBarangay = (b: string) => {
    toggle('brgy', b);
    document.getElementById('glance')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  const filterWords = [
    f.brgy && (f.brgy === NO_BARANGAY ? 'no barangay named' : `Barangay ${f.brgy}`),
    f.kind && kindLabel(f.kind),
    f.program && programWords(f.program),
    f.office && officeWords(f.office),
    f.q && `“${f.q}”`,
  ].filter(Boolean) as string[];

  const biggest = [...all].sort((a, b) => amount(b) - amount(a))[0];

  return (
    <>
      <section className="hero">
        <p className="eyebrow">{config.name}<span className="sep">·</span>2027 national budget</p>
        <h1>{php(total(all))} for {plural(all.length, 'national project')} in {name}</h1>
        <div className="lede">
          <p>
            Every national project in the 2027 budget whose title names {name}, with how much it gets and the page of the
            official document it is on.
          </p>
        </div>
        <dl className="figures">
          <div>
            <dt className="label">2027 budget for {name}</dt>
            <dd className="figure num stat-accent">{php(total(all))}</dd>
            <dd className="figure-sub">{plural(all.length, 'project')}</dd>
          </div>
          <div>
            <dt className="label">Biggest project</dt>
            <dd className="figure num">{biggest ? php(amount(biggest)) : '—'}</dd>
            <dd className="figure-sub">{biggest ? <Link to={`/projects/${biggest.dataset}/${encodeURIComponent(biggest.id)}`}>{cleanTitle(biggest.title)}</Link> : null}</dd>
          </div>
          <div>
            <dt className="label">{hasBarangays ? 'Barangays named' : 'Kinds of project'}</dt>
            <dd className="figure num">{hasBarangays ? count(barangays.rows.length) : count(new Set(kinds.values()).size)}</dd>
            <dd className="figure-sub">
              {hasBarangays ? <>of {count((config.barangays ?? []).length)} barangays · <a href="#barangays">see them</a></> : <>roads, buildings, flood control and more</>}
            </dd>
          </div>
        </dl>
        <p className="fine">{BUDGET_NOTE}</p>
      </section>

      <section className="section" id="glance" aria-labelledby="glance-h">
        <div className="list-head">
          <h2 id="glance-h" className="section-h">
            At a glance
            {narrowed && <span className="muted"> · {count(filtered.length)} of {count(all.length)} projects</span>}
          </h2>
          {narrowed && <button type="button" className="button button-quiet" onClick={clearAll}>Show all projects</button>}
        </div>
        <p className="section-lede">
          {filterWords.length ? <>Showing: <strong>{filterWords.join(' · ')}</strong>. </> : null}
          Hover over or tap any bar or dot for the details. Click one to narrow down the whole page.
        </p>
        {filtered.length ? (
          <Glance filtered={filtered} kindRows={without('kind')} kinds={kinds} kind={f.kind} onKind={(k) => toggle('kind', k)} />
        ) : (
          <p className="state">No project matches these filters.</p>
        )}
      </section>

      {hasBarangays && (
        <section className="section" id="barangays" aria-labelledby="brgy-h">
          <h2 id="brgy-h" className="section-h">By barangay</h2>
          <p className="section-lede">
            A project is placed in the barangay its title names. Click a barangay to see only its projects. A project that names
            two barangays counts in both, so these do not add up to the city’s total.
          </p>
          <BarangayChart tally={barangays} active={f.brgy} onPick={pickBarangay} />
          {barangays.none.length > 0 && (
            <p className="fine">
              <strong>Barangays with no project listed by name ({count(barangays.none.length)}):</strong> {barangays.none.join(', ')}.
              This does not mean they get nothing. A project that does not name its barangay is listed under “No barangay named”.
            </p>
          )}
        </section>
      )}

      <section className="section" id="projects" aria-labelledby="list-h">
        <div className="list-head">
          <h2 id="list-h" className="section-h">
            {f.brgy ? (f.brgy === NO_BARANGAY ? 'Projects that name no barangay' : `Projects in ${f.brgy}`) : 'Every project'}
            <span className="muted"> · {narrowed ? `${count(filtered.length)} of ${count(all.length)}` : count(all.length)}</span>
          </h2>
          <button type="button" className="button button-quiet" onClick={() => downloadText(`${config.id}-fy2027-projects.csv`, projectsCsv(filtered))}>
            Download as spreadsheet (CSV){narrowed ? ` · ${count(filtered.length)}` : ''}
          </button>
        </div>

        <div className="toolbar">
          <label className="field field-grow">
            <span className="label">Search</span>
            <input type="search" value={f.q} placeholder="School, road, hospital, street…" onChange={(e) => setParam('q', e.target.value)} />
          </label>
          {hasBarangays && (
            <label className="field">
              <span className="label">Barangay</span>
              <select value={f.brgy} onChange={(e) => setParam('brgy', e.target.value)}>
                <option value="">All barangays</option>
                {[...barangays.rows].sort((a, b) => a.name.localeCompare(b.name)).map((b) => (
                  <option key={b.name} value={b.name}>{b.name} ({count(b.rows)})</option>
                ))}
                {barangays.unnamed.rows > 0 && <option value={NO_BARANGAY}>No barangay named ({count(barangays.unnamed.rows)})</option>}
              </select>
            </label>
          )}
          <label className="field">
            <span className="label">Type of project</span>
            <select value={f.kind} onChange={(e) => setParam('kind', e.target.value)}>
              <option value="">All types</option>
              {KINDS.filter((k) => all.some((p) => kinds.get(p.key) === k.key)).map((k) => (
                <option key={k.key} value={k.key}>{k.label} ({count(all.filter((p) => kinds.get(p.key) === k.key).length)})</option>
              ))}
            </select>
          </label>
          {programs.length > 1 && (
            <label className="field">
              <span className="label">Program</span>
              <select value={f.program} onChange={(e) => setParam('program', e.target.value)}>
                <option value="">All programs</option>
                {programs.map(([k, n]) => <option key={k} value={k}>{programWords(k)} ({count(n)})</option>)}
              </select>
            </label>
          )}
          {offices.length > 1 && (
            <label className="field">
              <span className="label">Handled by</span>
              <select value={f.office} onChange={(e) => setParam('office', e.target.value)}>
                <option value="">Any office</option>
                {offices.map(([o, n]) => <option key={o} value={o}>{officeWords(o)} ({count(n)})</option>)}
              </select>
            </label>
          )}
          {showReasons && (
            <label className="field">
              <span className="label">Listed because</span>
              <select value={f.why} onChange={(e) => setParam('why', e.target.value)}>
                <option value="">Any reason</option>
                {reasons.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </label>
          )}
          <label className="field">
            <span className="label">Sort by</span>
            <select value={sort} onChange={(e) => setParam('sort', e.target.value === 'amount' ? '' : e.target.value)}>
              {(Object.keys(SORTS) as Sort[]).map((k) => <option key={k} value={k}>{SORTS[k].label}</option>)}
            </select>
          </label>
        </div>

        {narrowed && (
          <p className="filter-sums">
            {php(total(filtered))} for {plural(filtered.length, 'project')}
            <span className="sep">·</span>
            <button type="button" className="link-button" onClick={clearAll}>Clear filters</button>
          </p>
        )}

        <ProjectTable rows={filtered.slice(0, shown)} kinds={kinds} showReasons={showReasons} showBarangay={hasBarangays} />

        {filtered.length === 0 && <p className="state">No project matches. Try fewer words or clear the filters.</p>}
        {filtered.length > shown && (
          <div className="more">
            <span className="muted">Showing {count(shown)} of {count(filtered.length)}</span>
            <button type="button" className="button" onClick={() => setShown((n) => n + PAGE)}>Show {count(Math.min(PAGE, filtered.length - shown))} more</button>
            <button type="button" className="button button-quiet" onClick={() => setShown(filtered.length)}>Show all</button>
          </div>
        )}
      </section>

      <OfficesSection />
    </>
  );
}

// ---------------------------------------------------------------------------
// At a glance: the map, the kinds of project, the biggest projects.
// ---------------------------------------------------------------------------

const CHART_TOP = 10;

function Glance({ filtered, kindRows, kinds, kind, onKind }: {
  filtered: ScopedProject[];
  kindRows: ScopedProject[];
  kinds: Map<string, Kind>;
  kind: string;
  onKind: (k: string) => void;
}) {
  const navigate = useNavigate();
  const open = (p: ScopedProject) => navigate(`/projects/${p.dataset}/${encodeURIComponent(p.id)}`);
  const [tab, setTab] = useState<'top' | 'all'>('top');

  const byKind = useMemo(() => {
    const n = new Map<string, { rows: number; amount: number }>();
    for (const p of kindRows) {
      const k = kinds.get(p.key) ?? 'other';
      const c = n.get(k) ?? { rows: 0, amount: 0 };
      c.rows++;
      c.amount += amount(p);
      n.set(k, c);
    }
    return KINDS.filter((k) => n.has(k.key)).map((k) => ({ ...k, ...n.get(k.key)! })).sort((a, b) => b.amount - a.amount);
  }, [kindRows, kinds]);

  const top = useMemo(() => [...filtered].sort((a, b) => amount(b) - amount(a)).slice(0, tab === 'top' ? CHART_TOP : filtered.length), [filtered, tab]);

  return (
    <div className="glance">
      <div className="charts card-map">
        <h3 className="chart-h">Where the projects are</h3>
        <ProjectMap rows={filtered} />
      </div>

      <div className="charts card-kind">
        <h3 className="chart-h">What kind of projects</h3>
        <Bars
          value={php}
          rows={byKind.map((k) => ({
            key: k.key,
            label: k.label,
            sub: plural(k.rows, 'project'),
            value: k.amount,
            active: kind === k.key,
            onPick: () => onKind(k.key),
            actionLabel: kind === k.key ? 'Show all types' : 'Show only these',
            tip: (
              <>
                <strong>{k.label}</strong>
                <span className="tip-row"><span>Projects</span><span>{count(k.rows)}</span></span>
                <span className="tip-row"><span>Amount</span><span>{phpFull(k.amount)}</span></span>
                <span className="tip-hint">{kind === k.key ? 'Click to show all types' : 'Click to show only these'}</span>
              </>
            ),
          }))}
        />
      </div>

      <div className="charts card-wide">
        <div className="charts-head">
          <h3 className="chart-h">The biggest projects</h3>
          {filtered.length > CHART_TOP && (
            <ChartTabs<'top' | 'all'> value={tab} onChange={setTab} tabs={[['top', `Top ${CHART_TOP}`], ['all', `All ${count(filtered.length)}`]]} />
          )}
        </div>
        <Bars
          value={php}
          rows={top.map((p) => ({
            key: p.key,
            label: cleanTitle(p.title),
            sub: [p.barangays.join(', '), kindLabel(kinds.get(p.key) ?? 'other')].filter(Boolean).join(' · '),
            value: amount(p),
            onPick: () => open(p),
            actionLabel: 'Open project',
            tip: (
              <>
                <strong>{cleanTitle(p.title)}</strong>
                <span className="tip-row"><span>Amount</span><span>{phpFull(p.house_php)}</span></span>
                <span className="tip-row"><span>Type</span><span>{kindLabel(kinds.get(p.key) ?? 'other')}</span></span>
                <span className="tip-hint">Click to see the project</span>
              </>
            ),
          }))}
        />
        <p className="chart-note">Click a project to see its details and the official document it is on.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// By barangay
// ---------------------------------------------------------------------------

interface BarangayRow { name: string; rows: number; amount: number }
interface BarangayTally { rows: BarangayRow[]; unnamed: BarangayRow; none: string[] }

function barangayTally(all: readonly ScopedProject[], names: string[]): BarangayTally {
  const empty = (name: string): BarangayRow => ({ name, rows: 0, amount: 0 });
  const by = new Map<string, BarangayRow>(names.map((n) => [n, empty(n)]));
  const unnamed = empty(NO_BARANGAY);
  for (const p of all) {
    const cells = p.barangays.length ? p.barangays.map((b) => by.get(b)!) : [unnamed];
    for (const c of cells) {
      c.rows++;
      c.amount += amount(p);
    }
  }
  const rows = [...by.values()].filter((r) => r.rows > 0).sort((a, b) => b.amount - a.amount || b.rows - a.rows || a.name.localeCompare(b.name));
  return { rows, unnamed, none: [...by.values()].filter((r) => !r.rows).map((r) => r.name) };
}

function BarangayChart({ tally, active, onPick }: { tally: BarangayTally; active: string; onPick: (b: string) => void }) {
  const [by, setBy] = useState<'money' | 'count'>('money');
  const { box, bind, layer } = useTip();
  const rows = useMemo(() => {
    const list = [...tally.rows].sort((a, b) => (by === 'money' ? b.amount - a.amount : b.rows - a.rows) || a.name.localeCompare(b.name));
    return tally.unnamed.rows ? [...list, tally.unnamed] : list;
  }, [tally, by]);
  const val = (r: BarangayRow) => (by === 'money' ? r.amount : r.rows);
  const max = Math.max(1, ...rows.map(val));
  return (
    <div className="charts">
      <div className="charts-head">
        <ChartTabs<'money' | 'count'> value={by} onChange={setBy} tabs={[['money', 'By amount'], ['count', 'By number of projects']]} />
      </div>
      <div className="cbox brgy-chart" ref={box} role="group" aria-label="Filter by barangay">
        {rows.map((r) => {
          const on = active === r.name;
          const label = r.name === NO_BARANGAY ? 'No barangay named (city-wide or unclear)' : r.name;
          return (
            <button
              key={r.name}
              type="button"
              className={`brow${on ? ' active' : ''}${r.name === NO_BARANGAY ? ' other' : ''}`}
              aria-pressed={on}
              {...bind(
                <>
                  <strong>{label}</strong>
                  <span className="tip-row"><span>Projects</span><span>{count(r.rows)}</span></span>
                  <span className="tip-row"><span>Amount</span><span>{phpFull(r.amount)}</span></span>
                  <span className="tip-hint">{on ? 'Click to show every barangay' : 'Click to show only this barangay'}</span>
                </>,
                () => onPick(r.name),
                on ? 'Show every barangay' : 'Show only this barangay',
              )}
            >
              <span className="brow-name">{label}</span>
              <span className="brow-track">
                <span className="brow-fill" style={{ width: `${Math.max(1, (val(r) / max) * 78)}%` }} />
                <span className="brow-v num">{by === 'money' ? php(r.amount || null) : plural(r.rows, 'project')}</span>
              </span>
            </button>
          );
        })}
        {layer}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

function ProjectTable({ rows, kinds, showReasons, showBarangay }: {
  rows: ScopedProject[];
  kinds: Map<string, Kind>;
  showReasons: boolean;
  showBarangay: boolean;
}) {
  if (!rows.length) return null;
  return (
    <div className="table table-simple" role="table" aria-label="Projects">
      <div className="tr th" role="row">
        <span role="columnheader">Project</span>
        <span role="columnheader" className="r">Amount</span>
      </div>
      {rows.map((p) => (
        <div className="tr" role="row" key={p.key}>
          <span role="cell" className="td-project">
            <Link to={`/projects/${p.dataset}/${encodeURIComponent(p.id)}`} className="project-title">{cleanTitle(p.title)}</Link>
            <span className="project-meta">
              {showBarangay && p.barangays.length > 0 && <span className="project-brgy">{p.barangays.join(', ')}</span>}
              <span>{kindLabel(kinds.get(p.key) ?? 'other')}</span>
              {p.office && <span>Handled by {officeWords(p.office)}</span>}
              {showReasons && <ReasonTags reasons={p.reasons} />}
            </span>
          </span>
          <span role="cell" className="r num strong" data-label="Amount">{php(p.house_php)}</span>
        </div>
      ))}
    </div>
  );
}
