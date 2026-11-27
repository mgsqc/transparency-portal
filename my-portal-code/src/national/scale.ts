/** The map's colour scale. */

/** Five shades of Mandaluyong blue, lightest for the smallest totals. */
export const SHADES = ['#dce6f6', '#b4c8eb', '#82a1d8', '#4673c2', '#1a4fa0'];

/** Quintile breaks of the regions' totals: each shade has about the same number of regions. */
export function breaksOf(values: number[]): number[] {
  const v = [...values].sort((a, b) => a - b);
  return [1, 2, 3, 4].map((i) => v[Math.floor((v.length * i) / 5)] ?? 0);
}
export const shadeOf = (n: number, breaks: number[]) => SHADES[breaks.filter((b) => n >= b).length];

