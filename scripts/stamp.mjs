// Marks every style, script, film and share picture in the site's pages with a piece of its own hash:
// css/base.css?v=1a2b3c4d. Browsers keep files for ten minutes, and without the mark
// somebody who was just here gets the new page with the old styles.
// Chat apps keep the picture even longer.
//   npm run site:stamp              after changing site/css, site/js, site/film or site/share.png
//   node scripts/stamp.mjs --check  fails if that was forgotten
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const site = new URL('../site/', import.meta.url);
const read = file => readFileSync(new URL(file, site), 'utf8');
const mark = file => createHash('sha256').update(readFileSync(new URL(file, site))).digest('hex').slice(0, 8);
let old = 0;
for (const page of ['index.html', 'privacy.html']) {
  const now = read(page);
  const want = now.replace(/((?:href|src|srcset|poster)="|content="https:\/\/openbrowsable\.github\.io\/)((?:css|js|film)\/[\w.-]+|share\.png)(?:\?v=\w+)?"/g, (_, before, file) =>
    `${before}${file}?v=${mark(file)}"`);
  if (now === want) continue;
  old++;
  if (!process.argv.includes('--check')) writeFileSync(new URL(page, site), want);
  console.log(`${process.argv.includes('--check') ? 'Out of date' : 'Marked'}: site/${page}`);
}
if (old && process.argv.includes('--check')) {
  console.error('Run "npm run site:stamp" and commit.');
  process.exitCode = 1;
}
