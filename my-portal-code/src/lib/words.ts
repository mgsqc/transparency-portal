/**
 * Plain words for residents. The budget documents and the API use
 * government terms (NEP, GAA, DEO, appropriation, insertion); the portal
 * shows these instead, and explains the official terms once, on About.
 */
import type { BridgeGroup } from '../api/types';
import type { DatasetKey } from '../config';

/** The two versions of the 2027 budget. */
export const PROPOSED = 'President’s proposal';
export const HOUSE = 'House-approved';
export const HOUSE_LONG = 'House-approved version';

/** What the House did to each project, in place of the API's status labels. */
export const GROUP_WORDS: Record<BridgeGroup, { label: string; help: string }> = {
  house_only: {
    label: 'Added by the House',
    help: 'Not in the President’s proposal; the House of Representatives added it. Worth a closer look: some are projects that were only renamed.',
  },
  nep_only: {
    label: 'Dropped by the House',
    help: 'In the President’s proposal but not in the House-approved version. Some were only renamed.',
  },
  unchanged: { label: 'Same amount', help: 'The House kept the amount the President proposed.' },
  increased: { label: 'Raised by the House', help: 'The House gave it more money than the President proposed.' },
  decreased: { label: 'Cut by the House', help: 'The House gave it less money than the President proposed.' },
  scope_review: {
    label: 'Changed, needs checking',
    help: 'The description changed between the two versions, so the two amounts may not be for the same work.',
  },
};

/** Each group's colour, as a CSS value: the same in the dots, bars and chips. */
export const GROUP_COLOR: Record<BridgeGroup, string> = {
  house_only: 'var(--c-added)',
  nep_only: 'var(--paper)',
  unchanged: 'var(--c-same)',
  increased: 'var(--c-raised)',
  decreased: 'var(--c-cut)',
  scope_review: 'var(--c-review)',
};

export const groupLabel = (g: BridgeGroup) => GROUP_WORDS[g]?.label ?? g;

/** The national programs, by what they build. */
export const PROGRAM_WORDS: Record<DatasetKey, string> = {
  dpwh: 'Public works',
  fmr: 'Farm-to-market roads',
  hfep: 'Health facilities',
  nia: 'Irrigation',
};
export const programWords = (k: DatasetKey | string) => PROGRAM_WORDS[k as DatasetKey] ?? k.toUpperCase();

/** "Metro Manila 1st District Engineering Office" → "Metro Manila 1st District"; "Central Office" → "DPWH main office". */
export function officeWords(office: string): string {
  if (/^central office$/i.test(office.trim())) return 'DPWH main office';
  return office.replace(/ District Engineering Office$/i, ' District').replace(/ DEO$/, ' District');
}

/** "Department of Education (DepEd)" → "Department of Education". */
export function departmentWords(description: string): string {
  return description.replace(/\s*\([^)]*\)\s*$/, '').trim() || description;
}

/**
 * What a project builds: from its program (irrigation, farm-to-market roads,
 * health facilities), else from words in its title. First rule wins, so the
 * order matters. scripts/national-core.mjs has the same rules for the national
 * figures: keep the two in step.
 */
export const KINDS = [
  { key: 'road', label: 'Roads & bridges' },
  { key: 'flood', label: 'Flood control & drainage' },
  { key: 'building', label: 'Community buildings & courts' },
  { key: 'school', label: 'Schools & colleges' },
  { key: 'health', label: 'Hospitals & health' },
  { key: 'farm', label: 'Farm-to-market roads' },
  { key: 'irrigation', label: 'Irrigation' },
  { key: 'water', label: 'Water & sanitation' },
  { key: 'other', label: 'Other projects' },
] as const;
export type Kind = (typeof KINDS)[number]['key'];

const KIND_RULES: [Kind, RegExp | null, string?][] = [
  ['irrigation', null, 'nia'],
  ['farm', null, 'fmr'],
  ['health', null, 'hfep'],
  ['irrigation', /irrigat/i],
  ['farm', /farm[- ]to[- ]market/i],
  ['health', /hospital|health|medical|clinic|infirmary/i],
  ['school', /school|college|universit|classroom|education|learning|academ/i],
  // A bridge over a river is a bridge, not flood control.
  ['road', /bridge|\bbr\./i],
  ['flood', /flood|drainage|pumping|revetment|slope protection|dike|seawall|esteros?|creek|river|channel|desilting|dredg|sabo|detention basin|coastal engineering|retarding|impounding|spillway|breakwater/i],
  ['road', /\broads?\b|street|highway|h-way|flyover|sidewalk|interchange|bypass|\bave(nue)?\b|\bblvd\b|pavement|asphalt|concret|\brd\b|\bk\d{3,4}\b|chainage|\bsta\.?\s*\d|expressway|tollway|viaduct|\broute\b|transport|maharlika|road network|\bjct\b/i],
  ['water', /water (supply|system)|potable|sanitation|septage|sewer/i],
  ['building', /multi[- ]?purpose|covered court|building|center|centre|hall|gym|court|evacuation/i],
];

/** When the title says nothing useful, the DPWH program it is listed under. */
const PROGRAM_RULES: [Kind, RegExp][] = [
  ['road', /asset preservation|network development|bridge program|road/i],
  ['flood', /flood/i],
  ['building', /building/i],
];

export const kindOf = (title: string, dataset?: string, program?: string | null): Kind => {
  for (const [kind, re, ds] of KIND_RULES) if (ds ? dataset === ds : re!.test(title)) return kind;
  for (const [kind, re] of PROGRAM_RULES) if (program && re.test(program)) return kind;
  return 'other';
};

/** Labels that come from the data, with the official terms swapped for plain ones. */
export function plain(text: string | null | undefined): string | null {
  if (!text) return text ?? null;
  return text
    .replace(/\bthe NEP\b/g, 'the President’s proposal')
    .replace(/\bNEP\b/g, 'President’s proposal')
    .replace(/\bthe House bill\b/gi, 'the House-approved version')
    .replace(/\bHouse bill\b/gi, 'House-approved version')
    .replace(/\bHouse readings\b/gi, 'House drafts')
    .replace(/\bthird reading\b/gi, 'final House vote')
    .replace(/\bGAA\b/g, 'approved budget')
    .replace(/\bappropriations?\b/gi, 'money set aside');
}

/**
 * A project's title without the map coordinates some documents append
 * ("…, Mandaluyong, 14.58731333, 121.038835" or "(14.595093, 121.026348)").
 * The location is shown on the project's map instead.
 */
export function cleanTitle(title: string): string {
  return title
    .replace(/[\s,;]*\(?\s*-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}\s*\)?/g, '')
    .replace(/[\s,;]+$/, '')
    .trim() || title;
}
export const kindLabel = (k: string) => KINDS.find((x) => x.key === k)?.label ?? k;

/** The budget data's region keys, by the names residents use. */
export const REGION_NAMES: Record<string, string> = {
  I: 'Ilocos Region', II: 'Cagayan Valley', III: 'Central Luzon', 'IV-A': 'CALABARZON', V: 'Bicol Region',
  VI: 'Western Visayas', VII: 'Central Visayas', VIII: 'Eastern Visayas', IX: 'Zamboanga Peninsula',
  X: 'Northern Mindanao', XI: 'Davao Region', XII: 'SOCCSKSARGEN', NCR: 'Metro Manila', CAR: 'Cordillera',
  XIII: 'Caraga', MIMAROPA: 'MIMAROPA', NIR: 'Negros Island Region', BARMM: 'Bangsamoro (BARMM)',
  FA: 'Several places · foreign-assisted',
};

/** Said once wherever amounts are shown: which version they come from, and that it is not final. */
export const BUDGET_NOTE =
  'Amounts are from the House-approved version of the 2027 budget (House Bill 10858), the latest version published. They can still change before the budget is signed into law.';
