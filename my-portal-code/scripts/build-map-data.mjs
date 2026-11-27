/**
 * `npm run build:map`: refreshes public/data/ph-map.json (the national map's
 * shapes and figures) and public/data/kinds/*.json (every project, by kind). Run it when the budget data changes, then rebuild.
 * Takes a few minutes: it reads every 2027 project and searches every city.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { buildNational } from './national-core.mjs';

const out = new URL('../public/data/ph-map.json', import.meta.url);
const { kindLists, ...data } = await buildNational({ log: (m) => console.log(m) });
await mkdir(new URL('kinds/', new URL('.', out)), { recursive: true });
await writeFile(out, JSON.stringify(data));
for (const [kind, rows] of Object.entries(kindLists)) {
  await writeFile(new URL(`kinds/${kind}.json`, new URL('.', out)), JSON.stringify(rows));
}
const kb = Math.round(JSON.stringify(data).length / 1024);
console.log(`Wrote public/data/ph-map.json: ${data.regions.length} regions, ${data.cities.length} cities, ${kb} KB.`);
