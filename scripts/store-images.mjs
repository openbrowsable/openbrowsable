// Makes the pictures for the store listing: npm run store:images
// With "share" it makes only site/share.png, which chat apps show beside a link to the website:
//   npm run site:share
// store/pages.mjs holds the made-up apps, store/capture.mjs photographs the extension at work in
// them, and store/art.mjs puts the photos together.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, until } from '../test/browser.mjs';
import { STYLE, pictures, share } from './store/art.mjs';
import { capture, photo } from './store/capture.mjs';

const only = process.argv[2] === 'share';
const out = fileURLToPath(new URL(only ? '../site/' : '../store/images/', import.meta.url));
mkdirSync(out, { recursive: true });

const b = await launch({ size: '900,700' });
try {
  const all = only ? { share } : pictures(await capture(b));
  await Promise.all(Object.entries(all).map(async ([name, [width, height, tone, body]]) => {
    const t = await (await fetch(`http://127.0.0.1:${b.port}/json/new?about:blank`, { method: 'PUT' })).json();
    await b.evalIn(t, `document.open(); document.write(${JSON.stringify(`${STYLE}<body class="${tone}">${body}`)}); document.close(); 1`);
    // Without its typeface the headline would be missing from the picture.
    await until('the typeface', () => b.evalIn(t, `document.fonts.load('800 60px "Hanken Grotesk"').then(all => all.length > 0)`), 20_000);
    writeFileSync(join(out, `${name}.png`), Buffer.from((await photo(t, width, height, 1)).split(',')[1], 'base64'));
    console.log(`${name}.png`);
  }));
} finally {
  await b.close();
}
