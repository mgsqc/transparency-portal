import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import portal from './portal.config';
import { DEFAULT_API } from './src/config';

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The portal's name and description in the HTML itself, for link previews and search engines. */
function portalHtml(api: string): Plugin {
  const title = 'Philippines Open Budget · Where the 2027 national budget goes';
  const description = 'The 2027 national budget on a map of the Philippines: every region and city, what the President proposed and what the House approved, project by project. Data from BetterGov.ph.';
  const url = portal.siteUrl
    ? `<link rel="canonical" href="${escape(portal.siteUrl)}" />\n    <meta property="og:url" content="${escape(portal.siteUrl)}" />`
    : '';
  return {
    name: 'portal-html',
    transformIndexHtml: (html) =>
      html
        .replaceAll('%PORTAL_TITLE%', escape(title))
        .replaceAll('%PORTAL_NAME%', 'Philippines Open Budget')
        .replaceAll('%PORTAL_DESCRIPTION%', escape(description))
        .replaceAll('%PORTAL_API%', escape(api))
        .replaceAll('%PORTAL_URL_META%', url),
  };
}

/**
 * Development only: lets a page on this machine save the national map data
 * (public/data/ph-map.json) after building it in the browser with
 * scripts/national-core.mjs. `npm run build:map` does the same from Node.
 */
function saveMapData(): Plugin {
  return {
    name: 'save-map-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__save-map-data', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', async () => {
          try {
            const { kindLists, ...data } = JSON.parse(body);
            if (!Array.isArray(data.regions) || !Array.isArray(data.cities)) throw new Error('not map data');
            const { mkdir, writeFile } = await import('node:fs/promises');
            await mkdir('public/data/kinds', { recursive: true });
            await writeFile('public/data/ph-map.json', JSON.stringify(data));
            for (const [kind, rows] of Object.entries(kindLists ?? {})) {
              if (/^[a-z]+$/.test(kind)) await writeFile(`public/data/kinds/${kind}.json`, JSON.stringify(rows));
            }
            res.end('saved');
          } catch (e) {
            res.statusCode = 400;
            res.end(String(e));
          }
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const api = (env.VITE_API_BASE || portal.api || DEFAULT_API).replace(/\/+$/, '');
  return {
    plugins: [react(), portalHtml(api), saveMapData()],
    server: {
      host: '0.0.0.0',
      // Reserved in ~/projects/ports.md (transparency-portal). strictPort so a
      // collision fails loudly instead of moving the URL.
      port: 5132,
      strictPort: true,
      allowedHosts: ['dev.neonplayground.com'],
    },
    preview: { host: '0.0.0.0', port: 5132, strictPort: true },
  };
});
