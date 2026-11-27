/**
 * Small interactive charts, no chart library: horizontal bars drawn with CSS,
 * a tooltip on hover and keyboard focus, and a click that filters or opens.
 *
 * The NEP and the House bill are always drawn as two bars side by side, never
 * stacked: they are two versions of one budget, compared, not added.
 */
import type { ReactNode } from 'react';
import { useTip } from '../lib/use-tip';

export interface PairRow {
  key: string;
  label: ReactNode;
  /** A short note under the label: a count, an office. */
  sub?: ReactNode;
  nep: number | null;
  house: number | null;
  /** A status dot or other marker before the label. */
  mark?: ReactNode;
  active?: boolean;
  tip: ReactNode;
  onPick?: () => void;
  pickLabel?: string;
  /** The button a tap shows on a phone: "Open project", "Show only these". */
  actionLabel?: string;
}

/** Rows of NEP and House bill bars, side by side, on one scale. */
export function PairBars({ rows, value }: { rows: PairRow[]; value: (n: number | null) => string }) {
  const { box, bind, layer } = useTip();
  const max = Math.max(1, ...rows.flatMap((r) => [r.nep ?? 0, r.house ?? 0]));
  const pct = (n: number | null) => `${Math.max(n ? 0.6 : 0, ((n ?? 0) / max) * 82)}%`;
  return (
    <div className="cbox" ref={box}>
      <div className="pairs">
        {rows.map((r) => (
          <button
            key={r.key}
            type="button"
            className={`pair${r.active ? ' active' : ''}${r.onPick ? '' : ' static'}`}
            aria-pressed={r.onPick && r.active !== undefined ? r.active : undefined}
            aria-label={r.pickLabel}
            {...bind(r.tip, r.onPick, r.actionLabel)}
          >
            <span className="pair-label">
              {r.mark}
              <span className="pair-name">{r.label}</span>
              {r.sub && <span className="pair-sub">{r.sub}</span>}
            </span>
            <span className="pair-bars">
              <span className="pbar k-nep"><span className="pfill" style={{ width: pct(r.nep) }} /><span className="pv num">{value(r.nep)}</span></span>
              <span className="pbar k-house"><span className="pfill" style={{ width: pct(r.house) }} /><span className="pv num">{value(r.house)}</span></span>
            </span>
          </button>
        ))}
      </div>
      {layer}
    </div>
  );
}

export interface DeltaRow {
  key: string;
  label: ReactNode;
  sub?: ReactNode;
  delta: number;
  tip: ReactNode;
  onPick?: () => void;
  pickLabel?: string;
  /** The button a tap shows on a phone: "Open project", "Show only these". */
  actionLabel?: string;
}

/** Signed changes around a centre line: increases to the right, cuts to the left. */
export function DeltaBars({ rows, value }: { rows: DeltaRow[]; value: (n: number) => string }) {
  const { box, bind, layer } = useTip();
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.delta)));
  return (
    <div className="cbox" ref={box}>
      <div className="deltas">
        {rows.map((r) => {
          const w = `${Math.max(0.6, (Math.abs(r.delta) / max) * 70)}%`;
          const up = r.delta > 0;
          return (
            <button key={r.key} type="button" className="drow" aria-label={r.pickLabel} {...bind(r.tip, r.onPick, r.actionLabel)}>
              <span className="pair-label">
                <span className="pair-name">{r.label}</span>
                {r.sub && <span className="pair-sub">{r.sub}</span>}
              </span>
              <span className="dtrack">
                <span className="dhalf dneg">{!up && <span className="dfill down" style={{ width: w }} />}{!up && <span className="dv num">{value(r.delta)}</span>}</span>
                <span className="dhalf dpos">{up && <span className="dfill up" style={{ width: w }} />}{up && <span className="dv num">{value(r.delta)}</span>}</span>
              </span>
            </button>
          );
        })}
      </div>
      {layer}
    </div>
  );
}

export interface SingleRow {
  key: string;
  label: ReactNode;
  sub?: ReactNode;
  value: number;
  active?: boolean;
  tip: ReactNode;
  onPick?: () => void;
  actionLabel?: string;
}

/** One bar per row, on one scale. */
export function Bars({ rows, value }: { rows: SingleRow[]; value: (n: number) => string }) {
  const { box, bind, layer } = useTip();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="cbox" ref={box}>
      <div className="pairs">
        {rows.map((r) => (
          <button key={r.key} type="button" className={`pair single${r.active ? ' active' : ''}`} aria-pressed={r.active} {...bind(r.tip, r.onPick, r.actionLabel)}>
            <span className="pair-label">
              <span className="pair-name">{r.label}</span>
              {r.sub && <span className="pair-sub">{r.sub}</span>}
            </span>
            <span className="pair-bars">
              <span className="pbar k-gaa"><span className="pfill" style={{ width: `${Math.max(0.6, (r.value / max) * 82)}%` }} /><span className="pv num">{value(r.value)}</span></span>
            </span>
          </button>
        ))}
      </div>
      {layer}
    </div>
  );
}

/** A row of tab buttons over a chart. */
export function ChartTabs<K extends string>({ tabs, value, onChange }: { tabs: [K, string][]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="ctabs" role="tablist">
      {tabs.map(([k, label]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} className={`ctab${value === k ? ' active' : ''}`} onClick={() => onChange(k)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export interface StackPart {
  key: string;
  label: ReactNode;
  value: number;
  color: string;
  /** White text on this part. */
  dark?: boolean;
  active?: boolean;
  tip: ReactNode;
  onPick?: () => void;
  actionLabel?: string;
}

/** One bar split into parts of one whole (one version's total), with a legend that also filters. */
export function StackBar({ parts, value }: { parts: StackPart[]; value: (n: number) => string }) {
  const { box, bind, layer } = useTip();
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const anyActive = parts.some((p) => p.active);
  return (
    <div className="cbox" ref={box}>
      <div className="stack" role="group">
        {parts.filter((p) => p.value > 0).map((p) => (
          <button
            key={p.key}
            type="button"
            className={`stack-part${anyActive && !p.active ? ' dim' : ''}${p.dark ? ' on-dark' : ''}`}
            style={{ flexGrow: p.value / total, background: p.color }}
            aria-label={`${typeof p.label === 'string' ? p.label : ''} ${value(p.value)}`}
            aria-pressed={p.active}
            {...bind(p.tip, p.onPick, p.actionLabel)}
          >
            {p.value / total > 0.12 && <span className="stack-v num">{Math.round((p.value / total) * 100)}%</span>}
          </button>
        ))}
      </div>
      <div className="stack-key">
        {parts.map((p) => (
          <button key={p.key} type="button" className={`stack-key-item${p.active ? ' active' : ''}${anyActive && !p.active ? ' dim' : ''}`} aria-pressed={p.active} {...bind(p.tip, p.onPick, p.actionLabel)}>
            <i style={{ background: p.color }} />
            <span>{p.label}</span>
            <strong className="num">{value(p.value)}</strong>
          </button>
        ))}
      </div>
      {layer}
    </div>
  );
}
