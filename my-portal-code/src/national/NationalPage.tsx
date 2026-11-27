/**
 * The site's front page: the Philippines by region, with a panel on the right
 * that shows whatever the reader points at, and a way into every city's pages.
 */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { count, php, phpFull, plural } from '../lib/format';
import type { Async } from '../lib/portal-context';
import { useTitle } from '../lib/use-title';
import KindsChart from './KindsChart';
import { BUDGET_NOTE } from '../lib/words';
import TopBar from '../components/TopBar';
import { cleanTitle } from '../lib/words';
import { cityFullName, loadNational, type NationalCity, type NationalData, type NationalRegion, type Totals, type TopProject } from './data';
import NationalMap from './NationalMap';
import { breaksOf, SHADES } from './scale';

const BRAND = 'Philippines Open Budget';

export default function NationalPage() {
  useTitle(`${BRAND} · Where the 2027 national budget goes`);
  const [state, setState] = useState<Async<NationalData>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadNational().then(
      (value) => live && setState({ status: 'ready', value }),
      (error) => live && setState({ status: 'error', error: error instanceof Error ? error : new Error(String(error)) }),
    );
    return () => { live = false; };
  }, [attempt]);

  return (
    <>
      <header className="site-header">
        <TopBar>
          <a href="#map">Map</a>
          <a href="#kinds-h">Spending by kind</a>
        </TopBar>
      </header>
      <main className="page main">
        {state.status === 'ready' ? (
          <National data={state.value} />
        ) : state.status === 'loading' ? (
          <div className="state" role="status"><span className="spinner" aria-hidden="true" /> Loading the map…</div>
        ) : (
          <div className="state state-error" role="alert">
            <p><strong>Could not load the map.</strong> {state.error.message}</p>
            <button type="button" className="button" onClick={() => { setState({ status: 'loading' }); setAttempt((n) => n + 1); }}>Try again</button>
          </div>
        )}
      </main>
      <footer className="footer">
        <div className="page footer-inner">
          <div className="footer-top">
            <div>
              <p className="footer-brand">{BRAND}</p>
              <p className="muted">An independent citizens’ site. Not an official government site.</p>
            </div>
            <ul className="footer-links">
              <li><a href="https://budget.bettergov.ph/docs" target="_blank" rel="noopener">Where the data comes from: BetterGov.ph ↗</a></li>
            </ul>
          </div>
          <p className="footer-source">
            Source: the President’s 2027 budget proposal (NEP) and the House-approved version (House Bill 10858), via BetterGov.ph.
            Boundaries: Philippine Statistics Authority (PSGC), via <a href="https://github.com/faeldon/philippines-json-maps" target="_blank" rel="noopener">philippines-json-maps</a>.
            {state.status === 'ready' && state.value.dataBuiltAt && <> Data updated {new Date(state.value.dataBuiltAt).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })}.</>}
          </p>
        </div>
      </footer>
    </>
  );
}

function National({ data }: { data: NationalData }) {
  const [params, setParams] = useSearchParams();
  const selected = data.regions.some((r) => r.key === params.get('region')) ? params.get('region')! : '';
  const picked = data.cities.find((c) => c.slug === params.get('city')) ?? null;
  // Both live in the address, so Back undoes a click and a view can be shared.
  const select = (key: string) => setParams(key ? { region: key } : {});
  const pickCity = (slug: string) => {
    const c = data.cities.find((x) => x.slug === slug);
    setParams(c ? { region: c.region, city: c.slug } : selected ? { region: selected } : {});
  };
  const regionOf = (key: string) => data.regions.find((r) => r.key === key);
  const n = data.national;
  /** Show a city on the map and in the panel, and bring the map into view. */
  const showCity = (slug: string) => {
    pickCity(slug);
    requestAnimationFrame(() => document.getElementById('map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const breaks = useMemo(() => breaksOf(data.regions.map((r) => r.totals.house)), [data.regions]);

  return (
    <>
      <section className="hero nhero">
        <p className="eyebrow">2027 national budget<span className="sep">·</span>Every city in the Philippines</p>
        <h1>What is the national budget building in your city?</h1>
        <CitySearch cities={data.cities} onPick={showCity} />
        <div className="lede">
          <p>
            The 2027 budget has <strong>{php(n.house)}</strong> for <strong>{count(n.inHouse)}</strong> named projects across the
            country: roads, bridges, flood control, schools, hospitals and more. Find yours on the map.
          </p>
        </div>
        <p className="fine">{BUDGET_NOTE}</p>
      </section>

      <section className="nlayout" id="map" aria-label="Map and details">
        <div className="nmap-col">
          <NationalMap data={data} selected={selected} city={picked?.slug ?? ''} onSelect={select} onCity={pickCity} />
          <div className="nlegend">
            <span className="label">2027 budget per region</span>
            <span className="nscale">
              {SHADES.map((c, i) => (
                <span key={c} title={i === 0 ? `Under ${php(breaks[0])}` : i === SHADES.length - 1 ? `${php(breaks[i - 1])} and up` : `${php(breaks[i - 1])} to ${php(breaks[i])}`}>
                  <i style={{ background: c }} />
                </span>
              ))}
            </span>
            <span className="nscale-ends"><span>less</span><span>more</span></span>
          </div>
          <p className="fine">
            Click a region to zoom in. Dots are cities, sized by their budget. A city’s figure counts the
            projects whose title names it. A region’s figure counts all its projects, including those in towns and provinces, so
            it is more than its cities added up.
            {data.foreign && data.foreign.inHouse > 0 && <> {plural(data.foreign.inHouse, 'big foreign-assisted project')} ({php(data.foreign.house)}, such as the Bataan–Cavite Interlink Bridge) span several places and are counted in no region.</>}
            {data.noRegion.inHouse - (data.foreign?.inHouse ?? 0) > 0 && <> {plural(data.noRegion.inHouse - (data.foreign?.inHouse ?? 0), 'other project')} ({php(data.noRegion.house - (data.foreign?.house ?? 0))}), mostly irrigation, name no region.</>}
          </p>
        </div>
        <aside className="npanel" aria-live="polite">
          {picked ? (
            <CityCard city={picked} region={regionOf(picked.region)} onBack={() => pickCity('')} />
          ) : selected ? (
            <RegionCard region={regionOf(selected)!} cities={data.cities.filter((c) => c.region === selected)} onCity={pickCity} />
          ) : (
            <CountryCard data={data} onRegion={select} />
          )}
        </aside>
      </section>

      {data.kinds && data.kinds.length > 0 && <Kinds kinds={data.kinds} total={n.house} />}
    </>
  );
}

function Money({ t }: { t: Totals }) {
  return (
    <div className="nmoney">
      <strong className="nmoney-big num">{php(t.house)}</strong>
      <span className="nmoney-sub">{plural(t.inHouse, 'project')} in the 2027 budget</span>
    </div>
  );
}

function TopList({ items, href }: { items: TopProject[]; href?: (p: TopProject) => string | null }) {
  if (!items.length) return null;
  return (
    <ol className="ntop">
      {items.map((p) => {
        const link = href?.(p);
        const title = cleanTitle(p.t);
        return (
          <li key={`${p.d}:${p.id}`}>
            {link ? <a href={link}>{title}</a> : <span>{title}</span>}
            <span className="ntop-meta">
              <strong className="num">{php(p.h)}</strong>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function CountryCard({ data, onRegion }: { data: NationalData; onRegion: (k: string) => void }) {
  const regions = [...data.regions].sort((a, b) => b.totals.house - a.totals.house);
  const max = Math.max(1, ...regions.map((r) => r.totals.house));
  return (
    <div className="ncard">
      <p className="eyebrow">The whole country</p>
      <h2 className="ncard-h">Philippines</h2>
      <Money t={data.national} />
      <h3 className="ncard-sub">Regions, biggest budget first</h3>
      <ul className="nrank">
        {regions.map((r) => (
          <li key={r.key}>
            <button type="button" onClick={() => onRegion(r.key)}>
              <span className="nrank-name">{r.name}</span>
              <span className="nbar"><i className="k-house" style={{ width: `${(r.totals.house / max) * 100}%` }} /></span>
              <span className="num">{php(r.totals.house)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RegionCard({ region, cities, onCity }: {
  region: NationalRegion;
  cities: NationalCity[];
  onCity: (slug: string) => void;
}) {
  const ranked = [...cities].sort((a, b) => b.totals.house - a.totals.house);
  const max = Math.max(1, ...ranked.map((c) => c.totals.house));
  return (
    <div className="ncard">
      <p className="eyebrow">Region<span className="sep">·</span>{region.official}</p>
      <h2 className="ncard-h">{region.name}</h2>
      <Money t={region.totals} />
      {ranked.length > 0 && (
        <>
          <p className="ncard-tip">Tap a city here or on the map to see its figures.</p>
      <h3 className="ncard-sub">Cities, biggest budget first</h3>
          <ul className="nrank">
            {ranked.map((c) => (
              <li key={c.slug}>
                <button type="button" onClick={() => onCity(c.slug)}>
                  <span className="nrank-name">{c.name}</span>
                  <span className="nbar"><i className="k-house" style={{ width: `${(c.totals.house / max) * 100}%` }} /></span>
                  <span className="num">{c.totals.rows ? php(c.totals.house) : '—'}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 className="ncard-sub">Biggest projects in the region</h3>
      <TopList items={region.top} />
    </div>
  );
}

function CityCard({ city, region, onBack }: { city: NationalCity; region?: NationalRegion; onBack: () => void }) {
  const name = cityFullName(city);
  return (
    <div className="ncard">
      <button type="button" className="link-button ncard-back" onClick={onBack}>← {region ? region.name : 'Back'}</button>
      <p className="eyebrow">{[city.province && !/District/i.test(city.province) && city.province !== region?.name ? city.province : null, region?.name].filter(Boolean).join(' · ')}</p>
      <h2 className="ncard-h">{name}</h2>
      {city.totals.rows ? (
        <>
          <Money t={city.totals} />
          <a className="button button-primary nopen" href={`/${city.slug}/`}>See {city.name}’s budget →</a>
          <h3 className="ncard-sub">Biggest projects</h3>
          <TopList items={city.top.slice(0, 4)} href={(p) => `/${city.slug}/projects/${p.d}/${encodeURIComponent(p.id)}`} />
        </>
      ) : (
        <>
          <p className="muted">No 2027 project names {name} in its title. Projects for the city may still be listed under its province or region.</p>
          <a className="button nopen" href={`/${city.slug}/`}>Open {city.name}’s page →</a>
        </>
      )}
      <p className="fine">Exact amount: {phpFull(city.totals.house)}.</p>
    </div>
  );
}

function CitySearch({ cities, onPick }: { cities: NationalCity[]; onPick: (slug: string) => void }) {
  const [q, setQ] = useState('');
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const hits = q.trim()
    ? cities.filter((c) => norm(`${c.name} ${c.province} ${c.official}`).includes(norm(q.trim()))).slice(0, 8)
    : [];
  const pick = (slug: string) => { setQ(''); onPick(slug); };

  return (
    <div className="nsearch" id="find">
      <label className="nsearch-field">
        <span className="sr-only">Find your city</span>
        <input
          type="search"
          value={q}
          placeholder="Type your city, e.g. Davao, Mandaluyong…"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) pick(hits[0].slug); }}
        />
      </label>
      {q.trim() && (
        <ul className="nsearch-hits">
          {hits.length ? hits.map((c) => (
            <li key={c.slug}>
              <button type="button" onClick={() => pick(c.slug)}>
                <strong>{cityFullName(c)}</strong>
                <span className="muted">{/District/i.test(c.province) ? 'Metro Manila' : c.province}</span>
                <span className="num">{c.totals.rows ? php(c.totals.house) : '—'}</span>
              </button>
            </li>
          )) : <li className="muted small">No city by that name. Towns are not on the map yet.</li>}
        </ul>
      )}
    </div>
  );
}

/** The kinds of project the 2027 budget pays for most. */
function Kinds({ kinds, total }: { kinds: NonNullable<NationalData['kinds']>; total: number }) {
  return (
    <section className="section nkinds" aria-labelledby="kinds-h">
      <h2 id="kinds-h" className="section-h">What the government is spending on most</h2>
      <p className="section-lede">
        Every named project in the 2027 budget, by what it builds. Hover over or tap a bar for its biggest project.
      </p>
      <KindsChart kinds={kinds} total={total} />
    </section>
  );
}
