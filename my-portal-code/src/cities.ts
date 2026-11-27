/**
 * Every city has its own pages under its own path: /mandaluyong/, /pasig/,
 * /davao/… The national map is at the root.
 *
 * A city's configuration is made from the national data (its search and
 * bounds). Cities with a hand-written config (Mandaluyong, Pasig) use that
 * instead: it adds their barangays.
 */
import mandaluyong from '../portal.config';
import pasig from '../pasig.config';
import type { PortalConfig } from './config';
import { cityFullName, type NationalCity } from './national/data';

/** Hand-written configs, by city slug. Their search must match the national data's for the map and page to agree. */
const OVERRIDES: Record<string, PortalConfig> = {
  [mandaluyong.id]: mandaluyong,
  [pasig.id]: pasig,
};

/** The first part of a path: the city slug, or '' for the national map. */
export function slugOf(pathname: string): string {
  return pathname.split('/')[1] ?? '';
}

export function hasOverride(slug: string): boolean {
  return slug in OVERRIDES;
}

export function overrideConfig(slug: string): PortalConfig | null {
  return OVERRIDES[slug] ?? null;
}

/** A city page's configuration. */
export function cityConfig(city: NationalCity): PortalConfig {
  const hand = OVERRIDES[city.slug];
  if (hand) return hand;
  const [south, north, west, east] = city.bounds;
  return {
    id: city.slug,
    kind: city.kind === 'municipality' ? 'municipality' : 'city',
    name: cityFullName(city),
    shortName: city.name,
    operator: mandaluyong.operator,
    buildYourOwnStrip: false,
    map: { south, north, west, east },
    scope: {
      offices: [],
      places: [{ label: city.name, q: city.q, region: city.region, ...(city.must ? { must: city.must } : {}) }],
      districts: [],
      exclude: [],
    },
    barangays: [],
    reporting: { enabled: false },
  };
}
