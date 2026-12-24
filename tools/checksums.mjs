// node tools/checksums.mjs            writes checksums.txt from dist/ (run after a build)
// node tools/checksums.mjs <address>  checks that a hosted copy serves exactly those files and privacy rules
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const sha = (data) => createHash('sha256').update(data).digest('hex');
const site = process.argv[2];

if (!site) {
  const files = readdirSync('dist', { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').replace(/^dist\//, '')).sort();
  writeFileSync('checksums.txt', files.map((f) => `${sha(readFileSync(`dist/${f}`))}  ${f}\n`).join(''));
  console.log(`checksums.txt: ${files.length} files`);
} else {
  let bad = 0;
  const say = (ok, what) => { if (!ok) bad++; console.log(ok ? 'ok   ' : 'WRONG', what); };
  const rules = [...readFileSync('public/_headers', 'utf8').matchAll(/Content-Security-Policy: (.*)/g)].map((m) => m[1].trim());
  for (const line of readFileSync('checksums.txt', 'utf8').trim().split(/\r?\n/)) {
    const [sum, file] = line.split('  ');
    if (file === '_headers') continue; // settings for the host, not a page
    const got = await fetch(new URL(file === 'index.html' ? '/' : file, site), { cache: 'no-store' });
    say(got.ok && sha(Buffer.from(await got.arrayBuffer())) === sum, file);
    if (file === 'index.html') say(got.headers.get('content-security-policy') === rules[0], 'privacy rule for the page');
    if (file.includes('parser.worker')) say(got.headers.get('content-security-policy')?.endsWith(rules[1]), 'privacy rule for the file reader');
  }
  console.log(bad ? `${bad} things don't match` : 'This copy matches checksums.txt');
  process.exitCode = bad ? 1 : 0;
}
