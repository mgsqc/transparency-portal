/**
 * /gaa — the enacted budgets, 2020–2026, for the portal's area:
 * - each DPWH office's whole budget by year, from its district page, with the
 *   2027 NEP and House bill beside it but apart (they are not law);
 * - every program, activity or project in any department whose name names one
 *   of the portal's places, with its appropriation in each year.
 */
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import type { DistrictCard, DistrictOffice, Envelope } from '../api/types';
import { GAA_YEARS } from '../api/types';
import { shortNameOf } from '../config';
import { Await, Disclaimers, External } from '../components/Bits';
import { Bars } from '../components/Charts';
import { PageHead } from '../components/Chrome';
import { downloadText } from '../lib/csv';
import { count, php, phpFull, plural } from '../lib/format';
import { barangayMatcher, NO_BARANGAY } from '../lib/barangay';
import { firstYear, gaaCsv, gaaYearTotals, hasYear, lastYear, loadGaa, type GaaResult, type GaaRow } from '../lib/gaa';
import { usePortal, type Async } from '../lib/portal-context';
import { useTitle } from '../lib/use-title';
import { cleanTitle, departmentWords, KINDS, kindLabel, kindOf } from '../lib/words';

const PAGE = 100;

type GaaSort = 'amount' | 'newest' | 'oldest' | 'name';
/** Ties fall back to the latest year's amount, then the name. */
const GAA_SORTS: Record<GaaSort, string> = {
  amount: 'Amount',
  newest: 'Project date: newest first',
  oldest: 'Project date: oldest first',
  name: 'Name',
};
const FIRST = GAA_YEARS[0];
const LAST = GAA_YEARS[GAA_YEARS.length - 1];

export default function Enacted() {
  const { config, client, districts } = usePortal();
  const name = shortNameOf(config);
  useTitle(`Past budgets ${FIRST}–${LAST} · ${name}`);
  const places = config.scope.places ?? [];

  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [state, setState] = useState<Async<GaaResult>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!places.length) return;
    let live = true;
    loadGaa(client, config, (done, total) => live && setProgress({ done, total })).then(
      (value) => live && setState({ status: 'ready', value }),
      (error) => live && setState({ status: 'error', error: error instanceof Error ? error : new Error(String(error)) }),
    );
    return () => {
      live = false;
    };
  }, [client, config, places.length, attempt]);

  // #office-… links from the main page land on the office once it has rendered.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' });
  }, [hash, districts.status]);

  const placeList = places.map((p) => p.label).join(', ');
  return (
    <main className="page main">
      <PageHead
        eyebrow={<>Past budgets<span className="sep">·</span>{FIRST}–{LAST}<span className="sep">·</span>{name}</>}
        title={
          state.status === 'ready'
            ? `${plural(state.value.rows.length, 'national program or project', 'national programs and projects')} for ${placeList}, ${FIRST}–${LAST}`
            : `${name} in past national budgets, ${FIRST}–${LAST}`
        }
      >
        <p>
          Every year Congress passes the national budget and the President signs it into law. These are the approved budgets
          for {FIRST} to {LAST}: how much money each project was allowed to spend, not what was actually spent. The 2027 budget
          is not law yet; see the projects page for it.
        </p>
      </PageHead>

      <OfficeHistories />

      {places.length === 0 ? (
        <p className="fine section-gap">
          This site follows public works offices only. Past budgets list projects by name, not by office, so only each office’s
          yearly total is shown here.
        </p>
      ) : state.status === 'loading' ? (
        <div className="state" role="status">
          <span className="spinner" aria-hidden="true" /> Looking through every government department’s budget for {placeList}
          {progress && progress.total > 0 && <> · {count(progress.done)} of {count(progress.total)}</>}…
        </div>
      ) : state.status === 'error' ? (
        <div className="state state-error" role="alert">
          <p><strong>Could not load the past budgets.</strong> Please check your internet connection and try again. <span className="muted small">({state.error.message})</span></p>
          <button type="button" className="button" onClick={() => { setState({ status: 'loading' }); setAttempt((n) => n + 1); }}>Try again</button>
        </div>
      ) : (
        <Programs result={state.value} placeList={placeList} />
      )}

      <section className="section" aria-labelledby="gaa-notes-h">
        <h2 id="gaa-notes-h" className="section-h">How to read these numbers</h2>
        <ul className="plain-list fine-list">
          <li>Amounts are in pesos: the money each year’s approved budget (the General Appropriations Act, or GAA) set aside. They are not what was actually spent.</li>
          {places.length > 0 && (
            <>
              <li>A project is listed when its name mentions {placeList}. A project whose name does not say where it is will not be here.</li>
              <li>One row is one project name in one government office across the years. If a project was renamed, it shows as a new row. A dash (—) means no money under that name that year.</li>
              <li>“Project date” is the first and last year a project got money under its name.</li>
            </>
          )}
          <li>The 2027 amounts are the President’s proposal and the House-approved version. They are not law yet, and are never added to past years.</li>
        </ul>
      </section>
    </main>
  );
}

// ---------------------------------------------------------------------------
// DPWH offices, year by year
// ---------------------------------------------------------------------------

function OfficeHistories() {
  const { districts, config } = usePortal();
  if (!config.scope.offices?.length && !config.scope.districts?.length) return null;
  return (
    <Await state={districts} what="DPWH office budgets">
      {(list) => <OfficeHistoryList list={list} />}
    </Await>
  );
}

function OfficeHistoryList({ list }: { list: Envelope<DistrictCard>[] }) {
  const offices = useMemo(() => {
    const byId = new Map<string, DistrictOffice>();
    for (const env of list) for (const o of env.data.offices) if (!byId.has(o.id)) byId.set(o.id, o);
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  }, [list]);
  const officeDisclaimer = list.flatMap((e) => e.disclaimers).filter((d) => d.id === 'disclaimer-offices').slice(0, 1);
  if (!offices.length) return null;
  return (
    <section className="section" aria-labelledby="office-years-h">
      <h2 id="office-years-h" className="section-h">
        {offices.length === 1 ? 'The public works office’s budget, year by year' : `${count(offices.length)} public works offices’ budgets, year by year`}
      </h2>
      <p className="legend">
        <span><i className="sw sw-gaa" /> Approved budget, whole office</span>
        <span><i className="sw sw-nep" /> 2027 President’s proposal, whole office</span>
        <span><i className="sw sw-house" /> 2027 House-approved, listed projects only</span>
      </p>
      <div className="hgrid">
        {offices.map((o) => <OfficeHistory key={o.id} office={o} />)}
      </div>
      <Disclaimers items={officeDisclaimer} compact />
    </section>
  );
}

/** Three bars each: 2020–22, 2023–25, and 2026 with the two 2027 versions. */
const CONGRESSES = [{ label: '18th Congress' }, { label: '19th Congress' }, { label: '20th Congress' }];

function OfficeHistory({ office }: { office: DistrictOffice }) {
  const years = office.years ?? [];
  const slot = (fy: number, stage: string) => years.find((y) => y.fy === fy && y.stage === stage);
  const bars = [
    ...GAA_YEARS.map((fy) => ({ key: `${fy}`, label: String(fy), kind: 'gaa', v: slot(fy, 'gaa') })),
    { key: '2027-nep', label: 'Proposed', kind: 'nep', v: slot(2027, 'nep') },
    { key: '2027-house', label: 'House', kind: 'house', v: slot(2027, 'hgab3') },
  ];
  const max = Math.max(1, ...bars.map((b) => b.v?.php ?? 0));
  return (
    <article className="hcard" id={office.id}>
      <header>
        <h3>DPWH {office.name}</h3>
        <span className={`tag tier tier-${office.tier}`}>{office.tier_text}</span>
      </header>
      <div className="bars" role="img" aria-label={`Budget by year: ${bars.map((b) => `${b.label} ${b.v?.php != null ? phpFull(b.v.php) : 'not found'}`).join('; ')}`}>
        {bars.map((b) => (
          <div key={b.key} className={`bar-col k-${b.kind}`} title={b.v?.php != null ? `${b.v.stage_label} ${b.key.slice(0, 4)}: ${phpFull(b.v.php)} (${b.v.scope})` : 'The office was not found that year'}>
            <span className="bar-v num">{b.v?.php != null ? php(b.v.php).replace('₱', '') : '—'}</span>
            <span className="bar-track"><span className="bar-fill" style={{ height: `${((b.v?.php ?? 0) / max) * 100}%` }} /></span>
            <span className="bar-x">{b.label}</span>
          </div>
        ))}
      </div>
      <div className="congresses" aria-hidden="true">
        {CONGRESSES.map((c) => <span key={c.label}>{c.label}</span>)}
      </div>
      {office.co_served_districts.length > 0 && (
        <p className="fine">Whole office, shared with {office.co_served_districts.map((d) => d.label).join('; ')}; not split.</p>
      )}
    </article>
  );
}

// ---------------------------------------------------------------------------
// Programs and projects that name the place
// ---------------------------------------------------------------------------

function Programs({ result, placeList }: { result: GaaResult; placeList: string }) {
  const { config } = usePortal();
  const all = result.rows;
  const totals = useMemo(() => gaaYearTotals(all), [all]);
  const maxTotal = Math.max(1, ...totals.map((t) => t.amount));

  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const dept = params.get('dept') ?? '';
  const sortParam = params.get('sort') as GaaSort;
  const sort: GaaSort = sortParam in GAA_SORTS ? sortParam : 'amount';
  const yearParam = Number(params.get('year'));
  const year = (GAA_YEARS as readonly number[]).includes(yearParam) ? yearParam : null;
  const [shown, setShown] = useState(PAGE);
  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
    setShown(PAGE);
  };

  const brgy = params.get('brgy') ?? '';
  const kind = params.get('kind') ?? '';
  const kinds = useMemo(() => new Map(all.map((r) => [r.key, kindOf(r.name)])), [all]);
  const kindCounts = useMemo(() => {
    const n = new Map<string, number>();
    for (const k of kinds.values()) n.set(k, (n.get(k) ?? 0) + 1);
    return n;
  }, [kinds]);
  const barangaysOf = useMemo(() => {
    const match = barangayMatcher(config.barangays ?? []);
    return new Map(all.map((r) => [r.key, match(r.name)]));
  }, [all, config.barangays]);
  const brgyCounts = useMemo(() => {
    const n = new Map<string, number>();
    for (const bs of barangaysOf.values()) for (const b of bs.length ? bs : [NO_BARANGAY]) n.set(b, (n.get(b) ?? 0) + 1);
    return n;
  }, [barangaysOf]);
  const brgyOptions = [...brgyCounts.keys()].filter((b) => b !== NO_BARANGAY).sort((a, b) => a.localeCompare(b));

  const departments = useMemo(() => {
    const n = new Map<string, { label: string; rows: number }>();
    for (const r of all) {
      const d = n.get(r.department_id) ?? { label: departmentWords(r.department), rows: 0 };
      d.rows++;
      n.set(r.department_id, d);
    }
    return [...n.entries()].sort((a, b) => b[1].rows - a[1].rows);
  }, [all]);

  const filtered = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const y = year ? String(year) : null;
    const rows = all.filter((r) => {
      if (dept && r.department_id !== dept) return false;
      if (kind && kinds.get(r.key) !== kind) return false;
      if (y && !hasYear(r, y)) return false;
      if (brgy) {
        const bs = barangaysOf.get(r.key) ?? [];
        if (brgy === NO_BARANGAY ? bs.length > 0 : !bs.includes(brgy)) return false;
      }
      if (words.length) {
        const hay = `${r.name} ${r.department}`.toLowerCase();
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
    const amt = (r: GaaRow) => r.years[y ?? String(LAST)]?.amount ?? 0;
    const byAmount = (a: GaaRow, b: GaaRow) => amt(b) - amt(a);
    const cmp: Record<GaaSort, (a: GaaRow, b: GaaRow) => number> = {
      // The order the rows load in, unless a year is picked: then that year's amount.
      amount: (a, b) => (y ? byAmount(a, b) : 0),
      // Most recently funded first; among those, the one that started latest.
      newest: (a, b) => lastYear(b) - lastYear(a) || firstYear(b) - firstYear(a) || byAmount(a, b),
      // Earliest funded first; among those, the one that ended earliest.
      oldest: (a, b) => firstYear(a) - firstYear(b) || lastYear(a) - lastYear(b) || byAmount(a, b),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return sort === 'amount' && !y ? rows : [...rows].sort((a, b) => cmp[sort](a, b) || a.name.localeCompare(b.name));
  }, [all, q, dept, year, brgy, barangaysOf, sort, kind, kinds]);

  // Departments in the chosen year (the latest when none is chosen): one year, never years added.
  const chartYear = year ?? LAST;
  const deptChart = useMemo(() => {
    const y = String(chartYear);
    const n = new Map<string, { label: string; full: string; programs: number; amount: number }>();
    for (const r of all) {
      if (!hasYear(r, y)) continue;
      const d = n.get(r.department_id) ?? { label: departmentWords(r.department), full: r.department, programs: 0, amount: 0 };
      d.programs++;
      d.amount += r.years[y].amount;
      n.set(r.department_id, d);
    }
    return [...n.entries()].sort((a, b) => b[1].amount - a[1].amount);
  }, [all, chartYear]);
  const kindChart = useMemo(() => {
    const y = String(chartYear);
    const n = new Map<string, { rows: number; amount: number }>();
    for (const r of all) {
      if (!hasYear(r, y)) continue;
      const k = kinds.get(r.key) ?? 'other';
      const c = n.get(k) ?? { rows: 0, amount: 0 };
      c.rows++;
      c.amount += r.years[y].amount;
      n.set(k, c);
    }
    return [...n.entries()].map(([key, c]) => ({ key, label: kindLabel(key), ...c })).sort((a, b) => b.amount - a.amount);
  }, [all, chartYear, kinds]);
  const narrowed = filtered.length !== all.length;

  return (
    <>
      <section className="section" aria-labelledby="gaa-years-h">
        <h2 id="gaa-years-h" className="section-h">Money for {placeList}, year by year</h2>
        <p className="section-lede">Click a year to see that year’s projects and departments.</p>
        <div className="ystrip" role="group" aria-label="Pick a year">
          {totals.map((t) => (
            <button
              key={t.year}
              type="button"
              className={`ycell${year === t.year ? ' active' : ''}`}
              aria-pressed={year === t.year}
              onClick={() => setParam('year', year === t.year ? '' : String(t.year))}
            >
              <span className="label">{t.year}</span>
              <span className="ybar"><span style={{ height: `${(t.amount / maxTotal) * 100}%` }} /></span>
              <span className="yv num">{php(t.amount)}</span>
              <span className="ysub">{plural(t.programs, 'project')} funded</span>
            </button>
          ))}
        </div>
        <p className="fine">Each year counts only the projects whose name mentions {placeList}. Years are shown side by side, not added up.</p>
      </section>

      {deptChart.length > 0 && (
        <section className="section" aria-labelledby="gaa-dept-h">
          <h2 id="gaa-dept-h" className="section-h">Who funds them, and what kind, in {chartYear}</h2>
          <p className="section-lede">
            Pick a year above to change it. Click a bar to list only those projects below.
          </p>
          <div className="glance glance-2">
          <div className="charts">
            <h3 className="chart-h">Government departments</h3>
            <Bars
              value={php}
              rows={deptChart.slice(0, 12).map(([id, d]) => ({
                key: id,
                label: d.label,
                sub: plural(d.programs, 'project'),
                value: d.amount,
                active: dept === id,
                actionLabel: dept === id ? 'Show every department' : 'Show only these',
                onPick: () => {
                  setParam('dept', dept === id ? '' : id);
                  document.getElementById('programs')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                },
                tip: (
                  <>
                    <strong>{departmentWords(d.full)}</strong>
                    <span className="tip-row"><span>{chartYear}</span><span>{phpFull(d.amount)}</span></span>
                    <span className="tip-row"><span>Projects funded</span><span>{count(d.programs)}</span></span>
                    <span className="tip-hint">{dept === id ? 'Click to show every department' : 'Click to list only these'}</span>
                  </>
                ),
              }))}
            />
            {deptChart.length > 12 && <p className="chart-note">The 12 largest of {count(deptChart.length)} departments.</p>}
          </div>
          <div className="charts">
            <h3 className="chart-h">Kinds of projects</h3>
            <Bars
              value={php}
              rows={kindChart.map((k) => ({
                key: k.key,
                label: k.label,
                sub: plural(k.rows, 'project'),
                value: k.amount,
                active: kind === k.key,
                actionLabel: kind === k.key ? 'Show every kind' : 'Show only these',
                onPick: () => {
                  setParam('kind', kind === k.key ? '' : k.key);
                  document.getElementById('programs')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                },
                tip: (
                  <>
                    <strong>{k.label}</strong>
                    <span className="tip-row"><span>{chartYear}</span><span>{phpFull(k.amount)}</span></span>
                    <span className="tip-row"><span>Projects funded</span><span>{count(k.rows)}</span></span>
                    <span className="tip-hint">{kind === k.key ? 'Click to show every kind' : 'Click to list only these'}</span>
                  </>
                ),
              }))}
            />
          </div>
          </div>
        </section>
      )}

      <section className="section" id="programs" aria-labelledby="gaa-list-h">
        <div className="list-head">
          <h2 id="gaa-list-h" className="section-h">
            {narrowed ? `${count(filtered.length)} of ${plural(all.length, 'project')}` : `Every program and project (${count(all.length)})`}
          </h2>
          <button type="button" className="button button-quiet" onClick={() => downloadText(`${config.id}-gaa-${FIRST}-${LAST}.csv`, gaaCsv(filtered))}>
            Download as spreadsheet (CSV){narrowed ? ` · ${count(filtered.length)}` : ''}
          </button>
        </div>
        <div className="toolbar">
          <label className="field field-grow">
            <span className="label">Search</span>
             <input type="search" value={q} placeholder="Road, school, hospital…" onChange={(e) => setParam('q', e.target.value)} />
          </label>
          {brgyOptions.length > 0 && (
            <label className="field">
              <span className="label">Barangay</span>
              <select value={brgy} onChange={(e) => setParam('brgy', e.target.value)}>
                <option value="">All barangays</option>
                {brgyOptions.map((b) => <option key={b} value={b}>{b} ({count(brgyCounts.get(b) ?? 0)})</option>)}
                {brgyCounts.has(NO_BARANGAY) && <option value={NO_BARANGAY}>No barangay named ({count(brgyCounts.get(NO_BARANGAY)!)})</option>}
              </select>
            </label>
          )}
          <label className="field">
            <span className="label">Government department</span>
            <select value={dept} onChange={(e) => setParam('dept', e.target.value)}>
              <option value="">All departments</option>
              {departments.map(([id, d]) => <option key={id} value={id}>{d.label} ({count(d.rows)})</option>)}
            </select>
          </label>
          <label className="field">
            <span className="label">Type of project</span>
            <select value={kind} onChange={(e) => setParam('kind', e.target.value)}>
              <option value="">All types</option>
              {KINDS.filter((k) => kindCounts.has(k.key)).map((k) => <option key={k.key} value={k.key}>{k.label} ({count(kindCounts.get(k.key)!)})</option>)}
            </select>
          </label>
          <label className="field">
            <span className="label">Sort by</span>
            <select value={sort} onChange={(e) => setParam('sort', e.target.value === 'amount' ? '' : e.target.value)}>
              {(Object.keys(GAA_SORTS) as GaaSort[]).map((k) => (
                <option key={k} value={k}>{k === 'amount' ? `Amount (${year ?? LAST})` : GAA_SORTS[k]}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="label">Year</span>
            <select value={year ?? ''} onChange={(e) => setParam('year', e.target.value)}>
              <option value="">All years</option>
              {totals.map((t) => <option key={t.year} value={t.year}>{t.year} ({count(t.programs)})</option>)}
            </select>
          </label>
        </div>
        {narrowed && (
          <p className="filter-sums">
            {year ? <>{year}: {php(filtered.reduce((a, r) => a + (r.years[String(year)]?.amount ?? 0), 0))} for these {count(filtered.length)}</> : <>{count(filtered.length)} shown</>}
            <span className="sep">·</span>
            <button type="button" className="link-button" onClick={() => { setParams(new URLSearchParams(), { replace: true }); setShown(PAGE); }}>Clear filters</button>
          </p>
        )}

        {filtered.length > 0 && (
          <div className="table gtable" role="table" aria-label="Programs and projects, by year">
            <div className="tr th" role="row">
              <span role="columnheader">Program or project</span>
              {GAA_YEARS.map((y) => <span role="columnheader" key={y} className={`r${year === y ? ' ycol' : ''}`}>{y}</span>)}
            </div>
            {filtered.slice(0, shown).map((r) => <ProgramRow key={r.key} r={r} barangays={barangaysOf.get(r.key) ?? []} year={year} many={(config.scope.places?.length ?? 0) > 1} />)}
          </div>
        )}
        {filtered.length === 0 && <p className="state">No program matches. Try fewer words or clear the filters.</p>}
        {filtered.length > shown && (
          <div className="more">
            <span className="muted">Showing {count(shown)} of {count(filtered.length)}</span>
            <button type="button" className="button" onClick={() => setShown((n) => n + PAGE)}>Show {count(Math.min(PAGE, filtered.length - shown))} more</button>
            <button type="button" className="button button-quiet" onClick={() => setShown(filtered.length)}>Show all</button>
          </div>
        )}
        {result.queries.some((x) => x.truncated) && (
          <p className="fine">Some searches found more projects than this page can load, so a few may be missing.</p>
        )}
      </section>
    </>
  );
}

function ProgramRow({ r, barangays, year, many }: { r: GaaRow; barangays: string[]; year: number | null; many: boolean }) {
  return (
    <div className="tr" role="row">
      <span role="cell" className="td-project">
        <span className="gname">{cleanTitle(r.name)}</span>
        <span className="project-meta">
          <span className="label">{departmentWords(r.department)}</span>
          <YearSpan r={r} />
          {barangays.length > 0 && <span className="project-brgy">{barangays.join(', ')}</span>}
          <External href={`https://budget.bettergov.ph/d/${r.department_id}`}>department budget</External>
          {many && r.reasons.map((p) => <span key={p} className="tag tag-place">mentions {p}</span>)}
        </span>
      </span>
      {GAA_YEARS.map((y) => {
        const has = hasYear(r, y);
        const amount = r.years[String(y)]?.amount ?? 0;
        return (
          <span role="cell" key={y} data-label={String(y)} className={`r num gcell${has ? '' : ' none'}${year === y ? ' ycol' : ''}`} title={has ? phpFull(amount) : `No money under this name in ${y}`}>
            {has ? php(amount) : '—'}
          </span>
        );
      })}
    </div>
  );
}

/** "Funded 2021–2024", "Funded 2026": the first and last years with an appropriation. */
function YearSpan({ r }: { r: GaaRow }) {
  const a = firstYear(r);
  const b = lastYear(r);
  if (!a) return null;
  return <span className="gspan">Funded {a === b ? a : `${a}–${b}`}</span>;
}
