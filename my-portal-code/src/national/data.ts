/**
 * The national map's data, made by scripts/national-core.mjs and saved as
 * public/data/ph-map.json. Refresh it with `npm run build:map`.
 */
import type { BridgeGroup } from '../api/types';
import type { DatasetKey } from '../config';

export interface Totals {
  rows: number;
  /** House-approved pesos. */
  house: number;
  /** President's proposal pesos. */
  nep: number;
  /** Projects the House added. */
  added: number;
  /** Projects in the President's proposal. */
  proposed: number;
  /** Projects in the House-approved version. */
  inHouse: number;
}

/** A project; `r` is its region key. */
export interface TopProject { t: string; h: number | null; n: number | null; g: BridgeGroup; d: DatasetKey; id: string; r?: string }

export interface Kind { key: string; label: string; totals: Totals; top: TopProject[] }

export interface NationalRegion {
  key: string;
  name: string;
  official: string;
  psgc: number;
  /** SVG path in the map's units. */
  path: string;
  /** [x0, y0, x1, y1] in the map's units. */
  box: [number, number, number, number];
  totals: Totals;
  top: TopProject[];
}

export interface NationalCity {
  slug: string;
  psgc: number;
  name: string;
  official: string;
  /** The search its page runs: projects whose title has every word of it. */
  q: string;
  /** A pattern titles must also match (see PlaceQuery.must). */
  must?: string;
  region: string;
  province: string;
  kind: 'city' | 'municipality';
  lat: number;
  lon: number;
  /** [south, north, west, east] in degrees. */
  bounds: [number, number, number, number];
  /** Centre in the map's units. */
  x: number;
  y: number;
  totals: Totals;
  top: TopProject[];
}

export interface NationalData {
  builtAt: string;
  dataBuiltAt: string | null;
  view: { width: number; height: number };
  national: Totals;
  /** Every project by what it builds, largest House-approved total first. */
  kinds?: Kind[];
  noRegion: Totals;
  /** Foreign-assisted projects of the DPWH main office, counted in no region (part of noRegion). */
  foreign?: Totals;
  regions: NationalRegion[];
  cities: NationalCity[];
}

let cache: Promise<NationalData> | null = null;

/** The map data, fetched once per page load. */
export function loadNational(): Promise<NationalData> {
  cache ??= fetch('/data/ph-map.json').then((r) => {
    if (!r.ok) throw new Error(r.status === 404 ? 'The map data has not been made yet. Run npm run build:map.' : `Could not load the map data (${r.status}).`);
    return r.json() as Promise<NationalData>;
  });
  cache.catch(() => { cache = null; });
  return cache;
}

/** "Davao" → "Davao City"; "Quezon City" and "Pateros" stay as they are. */
export function cityFullName(c: Pick<NationalCity, 'name' | 'kind'>): string {
  return c.kind === 'city' && !/\bCity\b/.test(c.name) ? `${c.name} City` : c.name;
}

/** One project in a "View all" list: [title, amount, program, id, region key]. */
export type KindRow = [string, number, DatasetKey, string, string];

const kindCache = new Map<string, Promise<KindRow[]>>();

/** Every project of one kind, biggest first, fetched when first asked for. */
export function loadKind(kind: string): Promise<KindRow[]> {
  let hit = kindCache.get(kind);
  if (!hit) {
    hit = fetch(`/data/kinds/${kind}.json`).then((r) => {
      if (!r.ok) throw new Error(`Could not load the list (${r.status}).`);
      return r.json() as Promise<KindRow[]>;
    });
    hit.catch(() => kindCache.delete(kind));
    kindCache.set(kind, hit);
  }
  return hit;
}

/** A project's page on budget.bettergov.ph. */
export const projectUrl = (dataset: string, id: string) => `https://budget.bettergov.ph/hgab/2027/${dataset}/p/${encodeURIComponent(id)}`;
