import { readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

/** `npm run preview` sends the same headers as the real host, from public/_headers (Cloudflare Pages and Netlify format). */
const rules = readFileSync(new URL('./public/_headers', import.meta.url), 'utf8').split(/\r?\n(?=\/)/).map((block) => {
  const [path, ...lines] = block.trim().split(/\r?\n/);
  return { path: path!.replace('*', ''), headers: lines.map((l) => l.trim().split(/: (.*)/s).slice(0, 2) as [string, string]) };
});

export default defineConfig({
  plugins: [svelte(), {
    name: 'same-headers-as-host',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const sent = new Map<string, string>();
        // like the host, a header set twice is joined, so both policies apply
        for (const r of rules) if (req.url?.startsWith(r.path)) for (const [k, v] of r.headers) sent.set(k, sent.has(k) ? `${sent.get(k)}, ${v}` : v);
        for (const [k, v] of sent) res.setHeader(k, v);
        next();
      });
    },
  }],
  build: { assetsInlineLimit: 0 },
  worker: { format: 'es' },
  test: { include: ['src/**/*.test.ts'] },
});
