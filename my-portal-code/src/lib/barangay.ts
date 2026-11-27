/**
 * Places a project in the barangays its title names.
 *
 * The API does not say which barangay a project is in, but most LGU titles
 * spell it out ("…, Barangay Addition Hills, Mandaluyong"). Matching is on
 * whole words, ignoring case, accents and punctuation, so "Mabini-J. Rizal"
 * matches "Mabini J Rizal" and "New Zañiga" matches "New Zaniga".
 */
import type { Barangay } from '../config';

export const NO_BARANGAY = '(none)';

export const barangayName = (b: Barangay) => (typeof b === 'string' ? b : b.name);

const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function barangayMatcher(list: readonly Barangay[]): (title: string) => string[] {
  const keys = list.map((b) => ({
    name: barangayName(b),
    forms: [barangayName(b), ...(typeof b === 'string' ? [] : b.aliases ?? [])].map((f) => ` ${norm(f)} `),
  }));
  return (title) => {
    const t = ` ${norm(title)} `;
    return keys.filter((k) => k.forms.some((f) => t.includes(f))).map((k) => k.name);
  };
}
