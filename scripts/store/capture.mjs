// Photographs the extension at work. Every page, border, label, pointer, panel and question in
// the store pictures comes from here.
import { createServer } from 'node:http';
import { sleep, until } from '../../test/browser.mjs';
import { PAGES } from './pages.mjs';

// The website the agents visit, on both local addresses, because Chrome may try either.
async function shop() {
  const answer = (q, r) => { const page = PAGES[q.url]; r.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }); r.end(page ?? ''); };
  const listen = (port, host) => new Promise((yes, no) => { const s = createServer(answer); s.once('error', no); s.listen(port, host, () => yes(s)); });
  for (const port of [3000, 4000, 8080, 5173, 8000]) {
    const four = await listen(port, '127.0.0.1').catch(() => null);
    if (!four) continue;
    const six = await listen(port, '::1').catch(() => null);
    if (six) return { port, close: () => { four.close(); six.close(); } };
    four.close();
  }
  throw new Error('no free port');
}

// Photographs a tab the way it looks at this size, enlarged by zoom. The height may be a function
// that measures the page first.
export async function photo(target, width, height, zoom, before) {
  const ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map();
  await new Promise(r => { ws.onopen = r; });
  let n = 0;
  ws.onmessage = e => { const d = JSON.parse(e.data); waiting.get(d.id)?.(d.result ?? d.error); };
  const cdp = (method, params = {}) => new Promise(r => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const size = h => cdp('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: zoom, mobile: false });
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await size(typeof height === 'function' ? 600 : height);
  await sleep(400);
  if (before) await before();
  if (typeof height === 'function') await size(await height());
  await sleep(500);
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
  ws.close();
  return `data:image/png;base64,${data}`;
}

export async function capture(b) {
  const { port, close } = await shop();
  const find = path => until(path, async () => (await b.targets()).find(t => t.url.endsWith(path)));
  const need = r => { if (r.error) throw new Error(r.text); return r; };
  const open = async (agent, path) => { const r = need(await agent.call('tabs', { action: 'open', url: `http://localhost:${port}${path}` })); need(await agent.call('tabs', { action: 'show', tabId: Number(/tab (\d+)/.exec(r.text)[1]) })); };
  const QUESTION = 'panel.html?window';
  // A question's window is as high as its card and the space around it.
  const cardHeight = async () => Math.ceil(await b.evalIn(await find(QUESTION), `document.querySelector('.ask').getBoundingClientRect().bottom + 18`));
  const s = { port };
  try {
    const claude = await b.agent('claude-code'), anti = await b.agent('antigravity-client'), code = await b.agent('opencode');
    await open(claude, '/cart');
    need(await claude.call('type', { target: 'Promo code', text: 'SAVE20' }));
    s.cart = await photo(await find('/cart'), 770, 405, 1.2, async () => { s.answer = need(await claude.call('click', { target: 'Apply' })).text; });

    // The three tabs side by side, each as its own agent sees it.
    const NARROW = [416, 560, .875];
    await open(anti, '/signup');
    await open(code, '/board');
    s.slimBoard = await photo(await find('/board'), ...NARROW, async () => need(await code.call('hover', { target: 'Fix promo code' })));
    need(await anti.call('tabs', { action: 'show' }));
    s.slimSignup = await photo(await find('/signup'), ...NARROW, async () => need(await anti.call('hover', { target: 'Create account' })));
    need(await claude.call('tabs', { action: 'show' }));
    s.slimCart = await photo(await find('/cart'), ...NARROW, async () => need(await claude.call('hover', { target: 'Apply' })));

    for (const [host, rule] of [['bank.example', '{block:true}'], ['mail.example', `{caps:['read']}`], ['shop.example', `{caps:['read','act']}`]]) await b.user.tell(`{type:'rule', host:'${host}', rule:${rule}}`);
    s.rules = await photo(await find('/panel.html'), 400, 520, 1.5, async () => { await b.evalIn(await find('/panel.html'), `document.querySelector('#agents').parentElement.style.display = 'none'; document.documentElement.style.overflow = 'hidden'`); });

    need(await claude.call('navigate', { url: `http://birch.localhost:${port}/checkout` }));
    need(await claude.call('tabs', { action: 'show' }));
    need(await claude.call('hover', { target: 'Place order' }));
    const buying = claude.call('click', { target: 'Place order' });
    s.checkout = await photo(await find('/checkout'), 720, 420, 1.25, () => find(QUESTION));
    s.question = await photo(await find(QUESTION), 440, cardHeight, 1.6);
    await b.user.press('No');
    await buying;

    need(await anti.call('navigate', { url: `http://staging.localhost:${port}/login` }));
    need(await anti.call('tabs', { action: 'show' }));
    await until('the first question is gone', async () => !(await b.targets()).some(t => t.url.endsWith(QUESTION)));
    const handing = anti.call('ask_human', { message: 'Please log in to staging. I will test the invoices page after that.' });
    s.handover = await photo(await find(QUESTION), 440, cardHeight, 1.5);
    s.login = await photo(await find('/login'), 720, 493, 1.25);
    await b.user.press('Done');
    await handing;
    return s;
  } finally { close(); }
}
