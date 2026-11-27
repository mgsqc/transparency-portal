import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Envelope, ProjectDetail, Version } from '../api/types';
import { DATASET_KEYS, shortNameOf, type DatasetKey } from '../config';
import { Await, Disclaimers, External, StatusChip } from '../components/Bits';
import { LocationMap } from '../components/ProjectMap';
import { PairBars } from '../components/Charts';
import { php, phpDelta, phpFull } from '../lib/format';
import { cleanTitle, GROUP_WORDS, HOUSE, HOUSE_LONG, PROPOSED, kindLabel, kindOf, officeWords, plain, programWords } from '../lib/words';
import { usePortal, type Async } from '../lib/portal-context';
import { projectKey } from '../lib/scope';
import { useTitle } from '../lib/use-title';

const VERSIONS: Version[] = ['nep', 'hgab2', 'hgab3', 'api'];
/** Each version, in plain words; the official name is in the hint. */
const VERSION_WORDS: Record<Version, { label: string; hint: string }> = {
  nep: { label: PROPOSED, hint: 'The National Expenditure Program (NEP): the budget the President sends to Congress.' },
  hgab2: { label: 'House draft (2nd reading)', hint: 'House Bill 10858 as debated on second reading.' },
  hgab3: { label: HOUSE_LONG, hint: 'House Bill 10858 as approved on third (final) reading in the House.' },
  api: { label: 'Listed on the DPWH website', hint: 'The project as listed on the DPWH transparency website.' },
};

export default function Project() {
  const { dataset = '', id = '' } = useParams();
  const { client } = usePortal();
  const valid = (DATASET_KEYS as readonly string[]).includes(dataset);
  const [state, setState] = useState<{ key: string; value: Async<Envelope<ProjectDetail>> } | null>(null);
  const key = `${dataset}/${id}`;

  useEffect(() => {
    if (!valid) return;
    let live = true;
    client.project(dataset as DatasetKey, id).then(
      (value) => live && setState({ key, value: { status: 'ready', value } }),
      (error) => live && setState({ key, value: { status: 'error', error: error instanceof Error ? error : new Error(String(error)) } }),
    );
    return () => {
      live = false;
    };
  }, [client, dataset, id, key, valid]);

  if (!valid) {
    return (
      <main className="page main">
        <p className="state">This project could not be found. <Link to="/">Back to every project</Link></p>
      </main>
    );
  }
  const current: Async<Envelope<ProjectDetail>> = state?.key === key ? state.value : { status: 'loading' };
  return (
    <main className="page main">
      <p className="crumbs"><Link to="/">← All projects</Link></p>
      <Await state={current} what="the project">
        {(env) => <ProjectView env={env} />}
      </Await>
    </main>
  );
}

function ProjectView({ env }: { env: Envelope<ProjectDetail> }) {
  const { config, scope, client } = usePortal();
  const p = env.data;
  useTitle(`${cleanTitle(p.title)} · ${shortNameOf(config)}`);

  const inScope = scope.status === 'ready' ? scope.value.projects.find((x) => x.key === projectKey(p.dataset, p.id)) : undefined;
  const versions = VERSIONS.filter((v) => v !== 'api' || p.dataset === 'dpwh');

  const details: [string, string | null][] = [
    ['Type of project', kindLabel(kindOf(p.title, p.dataset, p.program))],
    ['Program', programWords(p.dataset)],
    ['Barangay', inScope?.barangays.length ? inScope.barangays.join(', ') : null],
    ['Handled by', p.office ? officeWords(p.office) : null],
    ['Region', p.region],
    ['Length', p.length_m != null ? `${Math.round(p.length_m).toLocaleString('en-US')} metres` : null],
  ];

  return (
    <article className="project">
      <p className="eyebrow">
        {programWords(p.dataset)}<span className="sep">·</span>2027 budget
        {p.office && <><span className="sep">·</span>{officeWords(p.office)}</>}
      </p>
      <h1 className="project-h">{cleanTitle(p.title)}</h1>
      <div className="project-status">
        <StatusChip group={p.bridge_group} held={p.held} />
        <p className="muted">{GROUP_WORDS[p.bridge_group].help}</p>
      </div>

      <div className="project-grid">
        <section aria-labelledby="amounts-h">
          <h2 id="amounts-h" className="section-h">How much, in each version of the budget</h2>
          <div className="charts project-chart">
            <PairBars
              value={php}
              rows={[{
                key: 'p',
                label: 'This project',
                nep: p.nep_php,
                house: p.house_php,
                tip: (
                  <>
                    <strong>{cleanTitle(p.title)}</strong>
                    <span className="tip-row"><span>{PROPOSED}</span><span>{phpFull(p.nep_php)}</span></span>
                    <span className="tip-row"><span>{HOUSE}</span><span>{phpFull(p.house_php)}</span></span>
                  </>
                ),
              }]}
            />
            <p className="legend"><span><i className="sw sw-nep" /> {PROPOSED}</span><span><i className="sw sw-house" /> {HOUSE}</span></p>
          </div>
          <h3 className="sub-h">The amounts, with the page of the official document</h3>
          <table className="amounts">
            <tbody>
              {versions.map((v) => {
                const amount = p[`${v}_php` as const];
                const pdf = p.pdf_url[v];
                const page = v === 'api' ? null : p[`${v}_page` as const];
                return (
                  <tr key={v}>
                    <th scope="row" title={VERSION_WORDS[v].hint}>{VERSION_WORDS[v].label}</th>
                    <td className="num r" title={phpFull(amount)}>{amount == null ? <span className="muted">not in this version</span> : phpFull(amount)}</td>
                    <td className="r">
                      {pdf ? <External href={pdf}>{page ? `See page ${page}` : 'Open the document'}</External> : <span className="muted">—</span>}
                    </td>
                  </tr>
                );
              })}
              <tr className="amounts-total">
                <th scope="row">Change made by the House</th>
                <td className="num r">{p.nep_php != null && p.house_php != null ? phpDelta(p.delta_php) : '—'}</td>
                <td />
              </tr>
            </tbody>
          </table>
          <p className="fine">
            The President’s proposal and the House-approved version are two drafts of the same budget, so compare them;
            never add them together. Open the page to check each amount against the official document yourself.
          </p>

          {p.labels.flags.length > 0 && (
            <>
              <h3 className="sub-h">Notes on this project</h3>
              <ul className="flags">
                {p.labels.flags.map((f) => <li key={f.code}>{plain(f.label)}{f.help ? <span className="muted"> {plain(f.help)}</span> : null}</li>)}
              </ul>
            </>
          )}
        </section>

        <aside className="project-side">
          <dl className="details">
            {details.filter(([, v]) => v).map(([k, v]) => (
              <div key={k}>
                <dt className="label">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>

          {p.lat != null && p.lon != null && (
            <div className="project-loc">
              <p className="label">Location given in the document</p>
              <LocationMap lat={p.lat} lon={p.lon} group={p.bridge_group} title={cleanTitle(p.title)} />
            </div>
          )}

          <p className="small links">
            <External href={p.url}>This project on budget.bettergov.ph</External>
            <br />
            <External href={client.href(p.api_url)}>Raw data (for developers)</External>
          </p>
        </aside>
      </div>

      <Disclaimers items={env.disclaimers} />
    </article>
  );
}
