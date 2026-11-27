import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Disclaimer, Overview } from '../api/types';
import { shortNameOf } from '../config';
import { Await, Disclaimers, External } from '../components/Bits';
import { PageHead } from '../components/Chrome';
import { count, date, plural } from '../lib/format';
import { SOURCE_CODE_URL } from '../lib/links';
import { usePortal } from '../lib/portal-context';
import type { ScopeResult } from '../lib/scope';
import { loadGaa, type GaaResult } from '../lib/gaa';
import { departmentWords, programWords } from '../lib/words';
import type { Async } from '../lib/portal-context';
import { useTitle } from '../lib/use-title';

/** How to read the numbers, for residents. */
const READING_RULES = [
  'These are amounts written in the budget, not money already spent.',
  'Amounts are in pesos, as the official documents print them. A dash (—) means the project is not in that version at all; it does not mean zero.',
  'The President’s proposal and the House-approved version are two drafts of the same budget. Compare them; never add them together.',
  '“Added by the House” and “Dropped by the House” are worth a closer look, but are not proof of wrongdoing. Some are projects that were only renamed or re-described.',
  '“Check the match” means the two versions were paired by a similar name, not the exact same one.',
  'The budget documents do not say which barangay a project is in. This site reads the barangay from the project’s title.',
];

/** The official terms residents will meet in the news and the documents, in plain words. */
const GLOSSARY: [string, string][] = [
  ['President’s proposal (NEP)', 'The National Expenditure Program: the budget the President sends to Congress each year.'],
  ['House-approved version (House Bill 10858)', 'The budget as passed by the House of Representatives on its third and final reading. The Senate and the President still act on it before it becomes law.'],
  ['Approved budget (GAA)', 'The General Appropriations Act: the budget once Congress passes it and the President signs it. It is the law that allows the government to spend.'],
  ['Appropriation', 'Money the budget sets aside for a project. It is permission to spend, not proof the money was spent.'],
  ['Added by the House (insertion)', 'A project in the House-approved version that was not in the President’s proposal.'],
  ['DPWH', 'The Department of Public Works and Highways, which builds roads, bridges, flood control and public buildings.'],
  ['District office (DEO)', 'A DPWH District Engineering Office: the local DPWH office that carries out the work in an area.'],
  ['Legislative district', 'The area a member of the House of Representatives (a congressman or congresswoman) represents.'],
];

export default function About() {
  const { scope, overview, config } = usePortal();
  useTitle(`About this site · ${shortNameOf(config)}`);
  return (
    <main className="page main">
      <Await state={scope} what="the project list">
        {(s) => (
          <Await state={overview} what="the notes on the data">
            {(ov) => <AboutView scope={s} overview={ov.data} />}
          </Await>
        )}
      </Await>
    </main>
  );
}

function AboutView({ scope, overview }: { scope: ScopeResult; overview: Overview }) {
  const { config, districts } = usePortal();
  const label = (k: string) => programWords(k);
  const disclaimers = new Map<string, Disclaimer>();
  for (const d of scope.disclaimers) disclaimers.set(d.id, d);
  if (districts.status === 'ready') for (const env of districts.value) for (const d of env.disclaimers) disclaimers.set(d.id, d);
  const meta = scope.meta;

  return (
    <>
      <PageHead
        eyebrow={<>About this site<span className="sep">·</span>{shortNameOf(config)}</>}
        title={`Where these ${plural(scope.projects.length, 'project')} come from`}
      >
        <p>
          Every amount comes from the official budget documents, through BetterGov.ph, a free public service that lines up the
          President’s proposal and the House-approved version project by project. This site asks it the questions below and
          shows every project it gets back. Nothing is added or changed.
        </p>
      </PageHead>

      <section className="section" aria-labelledby="q-h">
        <h2 id="q-h" className="section-h">How this site finds the 2027 projects</h2>
        <div className="table queries" role="table" aria-label="Queries">
          <div className="tr th" role="row">
            <span role="columnheader">Projects that…</span>
            <span role="columnheader">Program</span>
            <span role="columnheader" className="r">Found</span>
            <span role="columnheader" className="r">Kept</span>
            <span role="columnheader" className="r">Raw data</span>
          </div>
          {scope.queries.map((q, i) => (
            <div className="tr" role="row" key={i}>
              <span role="cell">
                {q.kind === 'office' ? <>are handled by <strong>{q.label}</strong></> : <>have a title that mentions <strong>{String(q.params.q)}</strong></>}
                {q.region && <span className="muted small"> · only in region {q.region}, or with no region given</span>}
              </span>
              <span role="cell">{label(q.dataset)}</span>
              <span role="cell" className="r num">{count(q.total)}</span>
              <span role="cell" className="r num">{count(q.kept)}</span>
              <span role="cell" className="r"><External href={q.api}>JSON</External></span>
            </div>
          ))}
        </div>
        <p className="fine">
          A project found more than once is shown once. Searching by name only finds projects whose title spells out the place;
          a project whose title does not mention it can only be found through the public works office that handles it.
        </p>
        {(config.barangays?.length ?? 0) > 0 && (
          <p className="fine">
            Barangays: the budget documents do not say which barangay a project is in. This site places each project in every
            one of the {count(config.barangays!.length)} barangays its title mentions, ignoring capital letters, accents and
            punctuation. A project whose title mentions none is listed under “no barangay named”. Nobody visited the sites.
          </p>
        )}
      </section>

      <GaaQuestions />

      <section className="section" aria-labelledby="x-h">
        <h2 id="x-h" className="section-h">2027 projects removed by hand: {count(scope.excluded.length)}</h2>
        {scope.excluded.length === 0 ? (
          <p>None. Every project found is shown.</p>
        ) : (
          <ul className="plain-list">
            {scope.excluded.map(({ exclusion, project }) => (
              <li key={exclusion.key}>
                {project ? (
                  <External href={project.url}>{project.title}</External>
                ) : (
                  <code>{exclusion.key}</code>
                )}
                <span className="muted"> — {exclusion.reason}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="section two-col" aria-labelledby="r-h">
        <div>
          <h2 id="r-h" className="section-h">How to read the numbers</h2>
          <ul className="plain-list">
            {READING_RULES.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>
        <div>
          <h2 className="section-h">Official words, in plain language</h2>
          <dl className="terms">
            {GLOSSARY.map(([term, meaning]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="section" aria-labelledby="d-h">
        <h2 id="d-h" className="section-h">The official documents</h2>
        <ul className="docs">
          {overview.documents.map((d) => (
            <li key={d.key}>
              <External href={d.pdf_url}>{d.title}</External>
              {d.source_url && <span className="muted small"> · <a href={d.source_url} target="_blank" rel="noopener">where it was published</a></span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="section" aria-labelledby="n-h">
        <h2 id="n-h" className="section-h">Notices from the data source</h2>
        <Disclaimers items={[...disclaimers.values()]} />
        <p className="fine">
          Data version <a href={`${meta.source_repo}/tree/${meta.source_commit}`} target="_blank" rel="noopener">{meta.source_commit.slice(0, 7)}</a>,
          built {date(meta.built_at)}. Every project nationwide: <External href={overview.url}>budget.bettergov.ph</External>.
        </p>
      </section>

      <section className="section build-own" aria-labelledby="b-h">
        <h2 id="b-h" className="section-h">Make a site like this for your own city or town</h2>
        <p>
          This site is free and open source. Anyone can copy it and set it up for their own province, city or municipality.
          <External href={SOURCE_CODE_URL}>How to make one</External> · <Link to="/">Back to the projects</Link>
        </p>
      </section>
    </>
  );
}

/** The 2020–2026 searches, published like the 2027 ones: every department with a match, and how to check it. */
function GaaQuestions() {
  const { client, config } = usePortal();
  const places = config.scope.places ?? [];
  const [state, setState] = useState<Async<GaaResult>>({ status: 'loading' });
  useEffect(() => {
    if (!places.length) return;
    let live = true;
    loadGaa(client, config).then(
      (value) => live && setState({ status: 'ready', value }),
      (error) => live && setState({ status: 'error', error: error instanceof Error ? error : new Error(String(error)) }),
    );
    return () => {
      live = false;
    };
  }, [client, config, places.length]);

  return (
    <section className="section" aria-labelledby="g-h">
      <h2 id="g-h" className="section-h">How this site finds the 2020–2026 projects</h2>
      {!places.length ? (
        <p>None: this site names no place, and past budgets list projects by name, not by office.</p>
      ) : state.status === 'loading' ? (
        <p className="state" role="status"><span className="spinner" aria-hidden="true" /> Loading the searches…</p>
      ) : state.status === 'error' ? (
        <p className="state state-error">Could not load the searches: {state.error.message}</p>
      ) : (
        <>
          <div className="table queries" role="table" aria-label="Searches of the enacted budgets">
            <div className="tr th" role="row">
              <span role="columnheader">Projects whose name mentions…</span>
              <span role="columnheader">Government department</span>
              <span role="columnheader" className="r">Found</span>
              <span role="columnheader" className="r">Loaded</span>
              <span role="columnheader" className="r">Raw data</span>
            </div>
            {state.value.queries.map((q) => (
              <div className="tr" role="row" key={q.place + q.department_id}>
                <span role="cell"><strong>{q.q}</strong></span>
                <span role="cell">{departmentWords(q.department)}</span>
                <span role="cell" className="r num">{count(q.matched)}</span>
                <span role="cell" className="r num">{count(q.fetched)}</span>
                <span role="cell" className="r"><External href={q.api}>JSON</External></span>
              </div>
            ))}
          </div>
          <p className="fine">
            All {count(state.value.searched)} government departments in the approved budgets were searched; those not listed
            had no match. A project found twice is shown once.
            {state.value.excluded.length > 0 ? ` ${plural(state.value.excluded.length, 'project')} removed by hand:` : ' None removed by hand.'}
          </p>
          {state.value.excluded.length > 0 && (
            <ul className="plain-list">
              {state.value.excluded.map(({ exclusion, row }) => (
                <li key={exclusion.key}>
                  {row ? row.name : <code>{exclusion.key}</code>}
                  <span className="muted"> — {exclusion.reason}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
