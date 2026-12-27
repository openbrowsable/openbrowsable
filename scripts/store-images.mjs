// Makes the pictures for the store listing: node scripts/store-images.mjs
// Pages, borders, labels, pointers, the panel and the questions are photographed from the
// extension at work. Only the window around a page and the headline are drawn.
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep, until } from '../test/browser.mjs';

const out = fileURLToPath(new URL('../store/images/', import.meta.url));
mkdirSync(out, { recursive: true });

const doc = (title, body) => `<!doctype html><title>${title}</title><style>
  * { box-sizing: border-box } body { margin: 0; padding: 30px 44px; background: #fff; color: #202124; font: 17px/1.45 system-ui } h1 { margin: 0 0 14px; font-size: 27px }
  input { font: inherit; padding: 9px 13px; border: 1px solid #b9bcc1; border-radius: 8px; width: 230px } button { font: inherit; font-weight: 600; padding: 10px 20px; border: 0; border-radius: 8px; background: #202124; color: #fff }
  .line { display: flex; justify-content: space-between; max-width: 520px; padding: 10px 0; border-bottom: 1px solid #e3e3e6 } .total { font-size: 25px; font-weight: 700; margin: 14px 0 } .row { display: flex; gap: 10px; margin-top: 16px }
  .cols { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px } .cols div { background: #f1f1f3; border-radius: 10px; padding: 12px; min-height: 200px } .cols p { margin: 10px 0 0; padding: 10px 12px; background: #fff; border-radius: 8px; box-shadow: 0 1px 3px #0002 }
  label { display: grid; gap: 5px; margin-bottom: 12px; width: 280px } label input { width: 100% }</style>${body}`;
const PAGES = {
  '/cart': doc('Your cart', `<h1>Your cart</h1><div class="line"><span>Laptop stand</span><span>$54.00</span></div><div class="row"><input aria-label="Promo code" placeholder="Promo code"><button onclick="t.textContent = 'Total $43.20'; ok.textContent = 'SAVE20 takes 20% off'">Apply</button></div><p id="ok" style="color:#188038;font-weight:600;margin:14px 0 0;min-height:24px"></p><p class="total" id="t">Total $54.00</p>`),
  '/checkout': doc('Checkout', '<h1>Checkout</h1><div class="line"><span>Laptop stand</span><span>$43.20</span></div><p class="total">Total $43.20</p><button>Place order</button>'),
  '/signup': doc('Sign up', '<h1>Create your account</h1><label>Email <input value="sam@example.com"></label><button>Create account</button>'),
  '/board': doc('Sprint board', '<h1>Sprint board</h1><div class="cols"><div><b>To do</b><p>Dark mode</p><p>Export as CSV</p></div><div><b>Doing</b><p id="card" role="button" tabindex="0">Fix promo code</p></div><div><b>Done</b><p>Cookie notice</p></div></div>'),
  '/login': doc('Staging', '<h1>Staging</h1><label>Work email <input></label><label>Password <input type="password"></label><button>Log in</button>'),
};
const server = createServer((q, r) => { const page = PAGES[q.url]; r.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }); r.end(page ?? ''); });
const twin = createServer((q, r) => server.emit('request', q, r));
const listen = (on, port, host) => new Promise((yes, no) => { on.once('error', no); on.listen(port, host, yes); });
let port;
for (port of [3000, 4000, 8080, 5173, 8000]) {
  try { await listen(server, port, '127.0.0.1'); } catch { continue; }
  try { await listen(twin, port, '::1'); break; } catch { await new Promise(r => server.close(r)); }
}

const b = await launch({ size: '900,700' });
try {
  // Photographs a tab the way it looks at this size, enlarged by zoom.
  const photo = async (target, width, height, zoom, before) => {
    const ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map();
    await new Promise(r => { ws.onopen = r; });
    let n = 0;
    ws.onmessage = e => { const d = JSON.parse(e.data); waiting.get(d.id)?.(d.result ?? d.error); };
    const cdp = (method, params = {}) => new Promise(r => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: zoom, mobile: false });
    await sleep(400);
    if (before) await before();
    await sleep(500);
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
    ws.close();
    return `data:image/png;base64,${data}`;
  };
  const find = path => until(path, async () => (await b.targets()).find(t => t.url.endsWith(path)));
  const need = r => { if (r.error) throw new Error(r.text); return r; };
  const open = async (agent, host, path) => { const r = need(await agent.call('tabs', { action: 'open', url: `http://${host}localhost:${port}${path}` })); need(await agent.call('tabs', { action: 'show', tabId: Number(/tab (\d+)/.exec(r.text)[1]) })); };

  const claude = await b.agent('claude-code');
  await open(claude, '', '/cart');
  need(await claude.call('type', { target: 'Promo code', text: 'SAVE20' }));
  const W = 768, H = 336, Z = 1.5;
  const cart = await photo(await find('/cart'), W, H, Z, async () => need(await claude.call('click', { target: 'Apply' })));

  const anti = await b.agent('antigravity-client');
  await open(anti, '', '/signup');
  const code = await b.agent('opencode');
  await open(code, '', '/board');
  const board = await photo(await find('/board'), W, H, Z, async () => need(await code.call('hover', { target: 'Export as CSV' })));

  await b.user.tell(`{type:'profile', name:'Work'}`);
  await b.user.tell(`{type:'rule', host:'bank.example', rule:{block:true}}`);
  await b.user.tell(`{type:'rule', host:'mail.example', rule:{caps:['read']}}`);
  const agents = await photo(await find('/panel.html'), 400, 250, 1.5);
  const rules = await photo(await find('/panel.html'), 400, 700, 1.5, async () => { await b.evalIn(await find('/panel.html'), `document.querySelector('#agents').parentElement.style.display = 'none'`); });

  need(await claude.call('navigate', { url: `http://shop.localhost:${port}/checkout` }));
  await claude.call('tabs', { action: 'show' });
  need(await claude.call('hover', { target: 'Place order' }));
  const buying = claude.call('click', { target: 'Place order' });
  const checkout = await photo(await find('/checkout'), W, H, Z, async () => { await find('panel.html?window'); });
  const question = await photo(await find('panel.html?window'), 440, 262, 1.4);
  await b.user.press('No');
  await buying;

  need(await anti.call('navigate', { url: `http://staging.localhost:${port}/login` }));
  await until('the first question is gone', async () => !(await b.targets()).some(t => t.url.endsWith('panel.html?window')));
  const handing = anti.call('ask_human', { message: 'Please log in to staging. I go on testing when you are done.' });
  const card = await photo(await find('panel.html?window'), 440, 300, 1.4);
  const login = await photo(await find('/login'), W, H, Z);
  await b.user.press('Done');
  await handing;

  // ---- putting it together ----
  const COLOR = { 'Claude Code': '#1a73e8', Antigravity: '#188038', opencode: '#9334e6' };
  const group = (name, tab, on) => `<span class="grp ${on ? 'on' : ''}" style="--c:${COLOR[name]}"><b>${name}</b><i>${tab}</i></span>`;
  const win = (groups, url, page) => `<div class="win"><div class="strip">${groups.join('')}</div><div class="bar"><span>${url}</span></div><img src="${page}"></div>`;
  const face = (extra = '') => `<svg viewBox="0 0 440 280" ${extra}><rect width="440" height="280" fill="#aeb4ff"/><path d="M0 0H440V74H246Q222 74 222 50V44Q222 26 204 26H64Q46 26 46 44V50Q46 74 22 74H0Z" fill="#17171a"/><rect x="164" y="122" width="36" height="86" rx="18" fill="#17171a"/><rect x="240" y="122" width="36" height="86" rx="18" fill="#17171a"/></svg>`;
  const style = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@800&display=block"><style>
    * { box-sizing: border-box; margin: 0 } body { position: relative; overflow: hidden; height: 100vh; background: #aeb4ff; color: #17171a; font: 21px system-ui } body.ink { background: #17171a; color: #f5f4f0 } img { display: block }
    h1 { position: absolute; left: 64px; top: 46px; right: 64px; font: 800 60px/1.04 "Hanken Grotesk", system-ui; letter-spacing: -.02em }
    .win { position: absolute; left: 64px; top: 158px; width: 1152px; border-radius: 16px 16px 0 0; overflow: hidden; background: #fff; box-shadow: 0 24px 70px #0005 } .win img { width: 1152px }
    .strip { display: flex; align-items: flex-end; gap: 12px; height: 62px; padding: 0 18px; background: #dfe0e4; color: #202124 } .grp { display: flex; align-items: center; height: 52px; border-bottom: 4px solid var(--c) } .grp b { margin-right: 6px; padding: 4px 11px; border-radius: 9px; background: var(--c); color: #fff; font-size: 20px }
    .grp i { padding: 0 20px; line-height: 48px; font-style: normal } .on i { background: #fff; border-radius: 12px 12px 0 0 } .bar { height: 58px; padding: 9px 18px } .bar span { display: block; padding: 0 20px; border-radius: 20px; background: #eceef2; color: #202124; line-height: 40px }
    .over { position: absolute; border-radius: 14px; box-shadow: 0 24px 70px #0007; overflow: hidden }</style>`;
  const L = `localhost:${port}`;
  const pictures = {
    '1-check': [1280, 800, '', `<h1>Your agent checks its own work</h1>${win([group('Claude Code', 'Your cart', 1)], `${L}/cart`, cart)}`],
    '2-tabs': [1280, 800, '', `<h1>Each agent has tabs of its own</h1>${win([group('Claude Code', 'Your cart'), group('Antigravity', 'Sign up'), group('opencode', 'Sprint board', 1)], `${L}/board`, board)}<img class="over" style="right:34px;top:318px;width:560px" src="${agents}">`],
    '3-ask': [1280, 800, '', `<h1>It asks before it buys or sends</h1>${win([group('Claude Code', 'Checkout', 1)], `shop.${L}/checkout`, checkout)}<img class="over" style="right:34px;top:300px" src="${question}">`],
    '4-rules': [1280, 800, 'ink', `<h1 style="width:500px;top:220px;font-size:72px">You decide where agents may go</h1><img class="over" style="right:64px;top:56px;width:600px;border-radius:14px 14px 0 0" src="${rules}">`],
    '5-login': [1280, 800, '', `<h1>You log in, then it goes on</h1>${win([group('Antigravity', 'Staging', 1)], `staging.${L}/login`, login)}<img class="over" style="right:34px;top:290px" src="${card}">`],
    tile: [440, 280, '', face('style="display:block;width:440px"')],
    marquee: [1400, 560, '', `<svg viewBox="0 0 1400 560" style="display:block"><rect width="1400" height="560" fill="#aeb4ff"/><path d="M0 0H1400V150H1010Q966 150 966 106V94Q966 54 926 54H474Q434 54 434 94V106Q434 150 390 150H0Z" fill="#17171a"/><rect x="610" y="236" width="70" height="170" rx="35" fill="#17171a"/><rect x="760" y="236" width="70" height="170" rx="35" fill="#17171a"/>${['#1a73e8', '#188038', '#e8710a'].map((c, i) => `<rect x="${1070 + i * 104}" y="54" width="84" height="48" rx="14" fill="${c}"/>`).join('')}</svg>`],
  };
  for (const [name, [width, height, tone, body]] of Object.entries(pictures)) {
    const t = await (await fetch(`http://127.0.0.1:${b.port}/json/new?about:blank`, { method: 'PUT' })).json();
    await b.evalIn(t, `document.open(); document.write(${JSON.stringify(style + `<body class="${tone}">${body}`)}); document.close(); document.fonts.ready.then(() => 1)`);
    const picture = await photo(t, width, height, 1, async () => {
      // Without its typeface the headline would be missing from the picture.
      await until('the typeface', () => b.evalIn(t, `document.fonts.load('800 60px "Hanken Grotesk"').then(all => all.length > 0)`), 20_000);
    });
    writeFileSync(join(out, `${name}.png`), Buffer.from(picture.split(',')[1], 'base64'));
    console.log(`${name}.png`);
  }
} finally {
  await b.close();
  server.close();
  twin.close();
}
