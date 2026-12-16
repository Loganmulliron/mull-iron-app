import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const index = join(dist, 'index.html');

if (!existsSync(index)) {
  console.error('dist/index.html is missing. Run expo export --platform web first.');
  process.exit(1);
}

writeFileSync(join(dist, '.nojekyll'), '');
const html = readFileSync(index, 'utf8');
const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://api.open-meteo.com; base-uri 'self'; form-action 'self'">`;
if (!html.includes('Content-Security-Policy')) {
  writeFileSync(index, html.replace('<head>', `<head>\n    ${csp}`));
}
copyFileSync(index, join(dist, '404.html'));
console.log('Prepared dist/ for GitHub Pages (.nojekyll and 404.html).');
