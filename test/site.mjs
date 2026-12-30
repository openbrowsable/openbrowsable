// Opens the website from disk, as a visitor's browser would lay it out, and uses it.
//   CHROME=... node test/site.mjs
import { readFileSync } from 'node:fs';
import { launch, sleep } from './browser.mjs';

const url = new URL('../site/index.html', import.meta.url).href;
const chrome = await launch({ size: '1440,900' });
let passed = 0, failed = 0;
const check = (what, wrong) => { if (wrong) { failed++; console.log(`FAIL  ${what}\n      ${wrong}`); } else { passed++; console.log(`ok    ${what}`); } };

// One connection per tab that stays open, because the size and theme last only as long as it does.
// Chrome drops a connection now and then when all pages are opened at once.
const again = async (open, left = 5) => { try { return await open(); } catch (e) { if (!left) throw e; await sleep(200); return again(open, left - 1); } };
async function visit(width, height, dark = false, calm = false, page = url) {
  const tab = await (await again(() => fetch(`http://127.0.0.1:${chrome.port}/json/new?about:blank`, { method: 'PUT' }))).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map(), errors = [];
  await new Promise(r => { ws.onopen = r; });
  let id = 0;
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) return waiting.get(m.id)?.(m.result ?? m.error);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    // The font comes from the network, and the page is fine without it.
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/fonts\.g/.test(m.params.entry.url)) errors.push(`${m.params.entry.text} ${m.params.entry.url}`);
  };
  const cdp = (method, params = {}) => new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async code => {
    const r = await cdp('Runtime.evaluate', { expression: `(() => { const $ = id => document.getElementById(id), all = s => [...document.querySelectorAll(s)]; ${code} })()`, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: calm ? 'reduce' : 'no-preference' }] });
  await cdp('Page.navigate', { url: page });
  await sleep(1200);
  await js(`return document.fonts.ready.then(() => 1)`);
  return { js, errors, front: () => cdp('Page.bringToFront'), close: () => ws.close() };
}

// Text of the page in the scene that is cut off, or lies under the chip.
const COVERED = `const v = $('view').getBoundingClientRect(), c = document.querySelector('.chip').getBoundingClientRect();
  return all('.scene .page.on *').filter(e => !e.children.length && e.textContent.trim()).filter(e => {
    const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect();
    return r.bottom > v.bottom || r.top < v.top || (r.bottom > c.top && r.top < c.bottom && r.right > c.left && r.left < c.right);
  }).map(e => e.textContent).join(', ');`;

const layouts = [[1920, 1000], [1440, 900], [1440, 720, true], [1280, 640], [1024, 700], [720, 900], [390, 844], [360, 740, true], [320, 640]].map(async ([w, h, dark]) => {
  const at = `${w}x${h}${dark ? ' dark' : ''}`, p = await visit(w, h, dark);
  check(`${at}: nothing sticks out sideways`, await p.js(`const d = document.documentElement; return d.scrollWidth > innerWidth && d.scrollWidth + ' px wide';`));
  // Below 960 px the scene is stacked, and too tall for one screen.
  if (w > 960) check(`${at}: the whole scene shows before scrolling`, await p.js(`const b = $('scene').getBoundingClientRect().bottom; return b > innerHeight && 'ends at ' + Math.round(b);`));
  check(`${at}: the headline has room under the menu`, await p.js(`const gap = document.querySelector('h1').getBoundingClientRect().top - document.querySelector('nav').getBoundingClientRect().bottom; return gap < 28 && Math.round(gap) + ' px';`));
  check(`${at}: "Add to Chrome" is in sight, in the menu and under the headline`, await p.js(`
    const seen = all('.menu a, .hero a').filter(a => a.textContent === 'Add to Chrome').filter(a => { const r = a.getBoundingClientRect(); return r.width && r.top >= 0 && r.bottom <= innerHeight && a.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); });
    return seen.length === 2 ? '' : 'seen ' + seen.length + ' times';`));
  check(`${at}: the menu is one line`, await p.js(`const h = document.querySelector('.menu').offsetHeight; return h > 70 && h + ' px high';`));
  await p.js(`$('pause').click()`);
  for (const [i, name] of ['Claude Code', 'Antigravity', 'opencode'].entries()) {
    await p.js(`all('.under [data-a]')[${i}].click()`);
    await sleep(700);
    check(`${at}: ${name}'s page is readable to the end`, await p.js(COVERED));
    check(`${at}: the chip says ${name}`, await p.js(`const t = document.querySelector('.chip').innerText; return !t.includes('${name} is working on this') && t;`));
  }
  check(`${at}: no errors`, p.errors.join('\n      '));
  p.close();
});

const use = (async () => {
  const p = await visit(1440, 900);
  const press = async (id, wants, where = id) => {
    await p.js(`$('${id}').click()`);
    const got = await p.js(`return $('${where}').textContent`);
    check(`pressing ${id}`, !got.includes(wants) && `expected "${wants}", got "${got}"`);
  };
  await press('pause', 'Play');
  await press('pause', 'Pause');
  check('the film loads only when somebody wants it', await p.js(`return $('film').networkState !== 1 || $('film').readyState ? 'state ' + $('film').networkState + ', ' + $('film').readyState : performance.getEntriesByType('resource').some(r => r.name.includes('.mp4')) && 'it was fetched';`));
  // Waits until the film shows a moment between two times.
  const plays = (from, to) => p.js(`const f = $('film'), end = Date.now() + 8000; return new Promise(r => { const look = () => f.currentTime > ${from} && f.currentTime < ${to} && !f.paused && f.videoWidth ? r('') : Date.now() > end ? r('at ' + f.currentTime + ', ' + (f.error?.message ?? (f.paused ? 'paused' : 'running'))) : setTimeout(look, 50); look(); });`);
  // Chrome does not load a film in a tab that nobody has looked at yet.
  await p.front();
  await p.js(`$('film').muted = true; $('play').click()`);
  check('the film plays', await plays(.05, 10) || await p.js(`return $('play').offsetWidth ? 'the picture still covers it' : ''`));
  await p.js(`all('#parts button')[3].click()`);
  // The mark comes when the jump is done, which takes a slow computer more than half a second.
  check('the film jumps to a part, and marks it', await plays(38.7, 42) || await p.js(`const end = Date.now() + 8000; return new Promise(r => { const look = () => { const now = all('#parts [aria-current=true]').map(b => b.dataset.at).join(); now === '38.8' ? r('') : Date.now() > end ? r('marked: ' + now + ($('film').seeking ? ', still jumping' : '')) : setTimeout(look, 50); }; look(); });`));
  await p.js(`$('film').pause()`);
  await press('swap', 'Staging site', 'csees');
  await press('swap', 'Sees one tab', 'csees');
  await press('no', 'The user said no', 'said');
  await press('again', 'Waiting', 'said');
  await press('yes', 'Order placed', 'order');
  await p.js(`document.querySelector('.self').open = true`);
  for (const [i, wants] of ['claude mcp add', '"mcpServers"', '"servers"', '"mcpServers"', '"mcp"'].entries()) {
    await p.js(`all('#which button')[${i}].click()`);
    const got = await p.js(`return $('c2').textContent`);
    check(`setup for agent ${i + 1}`, !(got.includes(wants) && /npx[^]*openbrowsable@latest/.test(got)) && got);
    const link = await p.js(`return $('one').offsetWidth ? $('one').getAttribute('href') ?? 'an empty button' : ''`);
    // Read the links the way the editors do.
    const config = i === 1 ? JSON.parse(atob(new URL(link).searchParams.get('config'))) : i === 2 ? JSON.parse(decodeURIComponent(link.split('?')[1])) : null;
    check(`button for agent ${i + 1}`, config ? JSON.stringify([config.command, config.args]) !== '["npx",["-y","openbrowsable@latest","mcp"]]' && link : link);
  }
  for (const i of [0, 1]) {
    await p.js(`all('[data-copy]')[${i}].click()`);
    await sleep(150);
    // Where the clipboard is out of reach, the text is selected instead.
    check(`copy button ${i + 1}`, await p.js(`const b = all('[data-copy]')[${i}], text = $(b.dataset.copy).textContent; return b.textContent === 'Copied' || (b.textContent === 'Selected' && getSelection().toString().trim() === text.trim()) ? '' : b.textContent;`));
  }
  // Chrome slows the clocks of a page that nobody looks at.
  let names;
  for (let i = 0; i < 20 && names !== 'Copy prompt,Copy'; i++) { await sleep(250); names = await p.js(`return all('[data-copy]').map(b => b.textContent).join()`); }
  check('copy buttons get their name back', names !== 'Copy prompt,Copy' && names);
  for (const id of ['demo', 'why', 'ask', 'setup']) check(`the menu stays on top and leaves the start of "${id}" free`, await p.js(`
    document.documentElement.style.scrollBehavior = 'auto';
    document.querySelector('.menu a[href="#${id}"]').click();
    const bar = document.querySelector('.menu').getBoundingClientRect(), head = $('${id}').querySelector('h2').getBoundingClientRect();
    const over = document.elementFromPoint(innerWidth / 2, 20)?.closest('.menu');
    return scrollY > 100 && bar.top === 0 && over && head.top >= bar.bottom && head.top < innerHeight ? '' : JSON.stringify({ scrollY, bar: bar.top, end: bar.bottom, head: head.top });`));
  check('"Add to Chrome" stays in reach, and leads to the store each time', await p.js(`
    scrollTo(0, 2500); const b = document.querySelector('.menu .btn').getBoundingClientRect(), links = all('a').filter(a => a.textContent === 'Add to Chrome').map(a => a.href);
    return b.top >= 0 && b.bottom < 80 && links.length === 3 && links.every(l => l === links[0] && l.startsWith('https://chromewebstore.google.com/detail/')) ? '' : links.join(' ') + ' ' + b.top;`));
  check('the menu lines up with the page', await p.js(`const x = s => Math.round(document.querySelector(s).getBoundingClientRect().left); return x('.menu .icon') === x('h1') ? '' : x('.menu .icon') + ' and ' + x('h1');`));
  check('the logo leads back to the top', await p.js(`document.querySelector('.menu .logo').click(); return scrollY || '';`));
  const look = (x, y) => p.js(`dispatchEvent(new PointerEvent('pointermove', { clientX: ${x}, clientY: ${y} })); return $('look').style.transform`);
  await p.js(`$('look').ownerSVGElement.scrollIntoView({ behavior: 'instant' })`);
  const left = await look(0, 400), right = await look(1440, 400);
  check('the face at the end looks at the mouse', !(/translate\(-\d/.test(left) && /translate\(\d/.test(right)) && `${left} and ${right}`);
  check('no id is used twice', await p.js(`const ids = all('[id]').map(e => e.id); return ids.filter((x, i) => ids.indexOf(x) !== i).join(', ')`));
  check('using it: no errors', p.errors.join('\n      '));
  p.close();
  const calm = await visit(1440, 900, false, true);
  check('with reduced motion, the scene stands still', await calm.js(`return $('pause').textContent !== 'Play' && 'it plays';`));
  check('with reduced motion, so does the face', await calm.js(`dispatchEvent(new PointerEvent('pointermove', { clientX: 0, clientY: 400 })); return $('look').style.transform;`));
  calm.close();
})();

const privacy = Promise.all([390, 1440].map(async width => {
  const p = await visit(width, 900, width === 390, false, new URL('privacy.html', url).href);
  check(`privacy policy at ${width}: fits, and has no errors`, p.errors.join() || await p.js(`return document.documentElement.scrollWidth > innerWidth && 'wider than the window';`));
  p.close();
}));

// Chat apps read these tags, need the picture's full address, and take the page's word for its size.
for (const page of ['index.html', 'privacy.html']) {
  const html = readFileSync(new URL(`../site/${page}`, import.meta.url), 'utf8'), tag = name => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)">`))?.[1];
  const png = readFileSync(new URL('../site/share.png', import.meta.url)), size = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
  check(`${page}: a link to it shows the picture`, !/^https:\/\/openbrowsable\.github\.io\/share\.png\?v=\w{8}$/.test(tag('og:image')) ? `${tag('og:image')}` : `${tag('og:image:width')}x${tag('og:image:height')}` !== size && `it is ${size}`);
  check(`${page}: a link to it shows the page's own words`, tag('og:description') !== tag('description') || !html.includes(`<title>${tag('og:title')}</title>`) ? `${tag('og:title')}: ${tag('og:description')}` : '');
}

try { await Promise.all([...layouts, use, privacy]); } finally { await chrome.close(); }
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
