// Real agents, real browser. Set CHROME to a Chrome for Testing binary.
// Usage: node test/e2e.mjs [--headed] [--front] [name filter]
// --front keeps the agents' tabs in front, so the pointer is drawn all the time.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, serve, sleep, until } from './browser.mjs';
import { pages } from './pages.mjs';

const headed = process.argv.includes('--headed'), front = process.argv.includes('--front');
const filter = process.argv.slice(2).find(a => !a.startsWith('--'));
const part = process.argv.find(a => a.startsWith('--part='))?.slice(7);

if (!filter && !part) {
  // Each part has its own browser and shares nothing, so run them side by side. Not on Windows:
  // there one entry in the registry says where the helper is, for every Chrome.
  const run = p => new Promise(done => {
    const child = spawn(process.execPath, [process.argv[1], `--part=${p}`, ...process.argv.slice(2)], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.on('close', code => { console.log(`== ${p}\n${out}`); done(code); });
  });
  const parts = ['setup', 'user', 'pages', 'agents', 'profiles', 'quiet'], codes = [];
  const lanes = process.platform === 'win32' ? 1 : Number(process.env.LANES) || parts.length;
  await Promise.all(Array.from({ length: lanes }, async () => { while (parts.length) codes.push(await run(parts.shift())); }));
  process.exit(codes.some(Boolean) ? 1 : 0);
}
const PARTS = { setup: 'setup', profiles: 'profiles', quiet: 'quiet', permission: 'user', consent: 'agents', handoff: 'user', forms: 'pages', dialogs: 'pages', frames: 'pages', page: 'pages', 'many agents': 'agents', 'closed pages': 'agents', 'short steps': 'agents', mouse: 'agents', border: 'agents' };
const hits = [];
const table = {};
const site = await serve(new Proxy(table, { get: (t, path) => { hits.push(path); return t[path]; } }));
Object.assign(table, pages(site.port));
const A = `localhost:${site.port}`, B = `127.0.0.1:${site.port}`;
let failed = 0, passed = 0;

async function group(name, checks) {
  if ((filter && !name.includes(filter)) || (part && PARTS[name] && PARTS[name] !== part)) return;
  for (const [what, fn] of Object.entries(checks)) {
    const begin = Date.now();
    const late = new Promise((_, no) => setTimeout(no, 40_000, new Error('Not finished after 40 s')).unref());
    try { await Promise.race([fn(), late]); passed++; console.log(`ok    ${name}: ${what} (${Date.now() - begin} ms)`); } catch (e) { failed++; console.log(`FAIL  ${name}: ${what}\n      ${String(e.message).split('\n').slice(0, 14).join('\n      ')}`); }
  }
}
const has = (r, ...parts) => { assert.equal(r.error, false, r.text); for (const p of parts) (p instanceof RegExp ? assert.match : (t, x) => assert.ok(t.includes(x), `expected ${JSON.stringify(x)} in:\n${t}`))(r.text, p); return r; };
const fails = (r, ...parts) => { assert.equal(r.error, true, `should fail but said:\n${r.text}`); for (const p of parts) assert.match(r.text, p); return r; };
const idOf = r => Number(/tab (\d+)/.exec(r.text)[1]);

const b = await launch({ headed, fresh: part === 'setup' });
const { user } = b;
const askFor = level => user.tell(`{type:'askFor', level:'${level}'}`);
const cards = async () => (await user.tell(`{type:'state'}`)).asks.length;

try {
  if (part === 'setup') await group('setup', {
    async 'the first agent to start sets up the browser by itself, and its first call works'() {
      assert.equal(existsSync(b.home), false);
      assert.equal((await user.tell(`{type:'state'}`)).link.connected, false);
      const begin = Date.now();
      const m = await b.agent('first');
      fails(await m.call('tabs', { action: 'list' }), /not turned OpenBrowsable on/);
      console.log(`      connected ${Date.now() - begin} ms after the agent started`);
      assert.ok(Date.now() - begin < 15_000);
      const note = JSON.parse(readFileSync(b.note, 'utf8'));
      assert.deepEqual(note.allowed_origins, [`chrome-extension://${b.extension}/`]);
      const launcher = readFileSync(note.path, 'utf8');
      assert.ok(note.path.startsWith(b.home) && launcher.includes(join(b.home, 'host/native-host.mjs')), launcher);
      await m.close();
    },
    async 'nothing works for an agent before the user has said yes'() {
      const m = await b.agent('early'), page = await b.welcome();
      const asks = at => until('the question', () => b.evalIn(at, `[...document.querySelectorAll('h1')].find(h => h.offsetHeight)?.textContent === 'Let agents use this browser?'`).catch(() => false));
      await asks(page);
      for (const [tool, args] of [['tabs', { action: 'open', url: `${A}/mark` }], ['tabs', { action: 'list' }], ['batch', { steps: [{ tool: 'tabs', args: { action: 'open', url: `${A}/mark` } }] }]]) fails(await m.call(tool, args), /not turned OpenBrowsable on/);
      assert.ok(!hits.includes('/mark'));
      const badge = at => b.evalIn(at, `chrome.action.getBadgeText({})`);
      assert.equal(await badge(page), '!');
      // Closed without an answer, it comes back when an agent needs it.
      await fetch(`http://127.0.0.1:${b.port}/json/close/${page.id}`);
      await until('page closed', async () => !(await b.targets()).some(t => t.id === page.id));
      for (const r of await Promise.all([1, 2, 3].map(() => m.call('tabs', { action: 'list' })))) fails(r, /not turned OpenBrowsable on/);
      const again = await b.welcome();
      assert.equal((await b.targets()).filter(t => t.url.endsWith('/welcome.html')).length, 1);
      await asks(again);
      await b.evalIn(again, `document.getElementById('agree').click()`);
      await until('says so', async () => /early is connected/.test(await b.evalIn(again, `document.getElementById('title').textContent`)));
      await until('the icon is quiet', async () => (await badge(again)) === '');
      has(await m.call('tabs', { action: 'open', url: `${A}/mark` }), 'marked');
      await m.close();
    },
    async 'an extension of another generation is not talked to'() {
      const [name] = readdirSync(join(b.home, 'run')).filter(f => f.endsWith('.json')), file = join(b.home, 'run', name);
      const real = readFileSync(file, 'utf8');
      try {
        for (const [protocol, says] of [[2, /newer than this server/], [0, /older than this server/]]) {
          writeFileSync(file, JSON.stringify({ ...JSON.parse(real), protocol }));
          fails(await (await b.agent('other')).call('tabs', { action: 'list' }), says);
        }
      } finally { writeFileSync(file, real); }
    },
    async 'a copy that the helper does not let in says so'() {
      const file = b.note, note = readFileSync(file, 'utf8');
      await user.tell(`{type:'welcome'}`);
      const page = await b.welcome();
      const shows = (title, badge) => until(title, () => b.evalIn(page, `chrome.action.getBadgeText({}).then(t => t === '${badge}' && document.getElementById('title').textContent === '${title}' && document.getElementById('store').offsetHeight > 0 === ${badge === '!'})`).catch(() => false));
      try {
        // What Chrome does to a copy with another id, seen from the helper's side.
        writeFileSync(file, JSON.stringify({ ...JSON.parse(note), allowed_origins: [`chrome-extension://${'a'.repeat(32)}/`] }));
        // A helper that dies right after it started is not tried again for a while.
        await sleep(5100);
        for (const f of readdirSync(join(b.home, 'run')).filter(f => f.endsWith('.json'))) process.kill(parseInt(f));
        await shows('This copy cannot connect', '!');
      } finally { writeFileSync(file, note); }
      await shows('Ready for your agent', '');
    },
    async 'it can be tried without an agent'() {
      const out = await new Promise(done => {
        const p = spawn(process.execPath, ['host/cli.mjs', 'try', `http://${A}/mark`], { env: b.env });
        let said = '';
        p.stdout.on('data', d => { said += d; if (/ten seconds/.test(said)) setTimeout(() => p.kill(), 300); });
        p.on('close', () => done(said));
      });
      assert.match(out, /Opened tab \d+[^]*marked[^]*This is what an agent gets/);
    },
    async 'later agents change nothing'() {
      const files = [process.platform === 'win32' ? 'native-host.bat' : 'native-host', 'host/about.json', 'host/native-host.mjs'].map(f => join(b.home, f));
      const times = () => files.map(f => statSync(f).mtimeMs);
      const before = times();
      has(await (await b.agent('second')).call('tabs', { action: 'open' }));
      assert.deepEqual(times(), before);
    },
  });
  const guard = part === 'setup' ? null : await b.agent('guard');
  await group('permission', {
    async 'a blank page is no way around approval'() {
      const m = await b.agent('blank');
      has(await m.call('tabs', { action: 'open' }));
      fails(await m.call('eval', { code: '1+1' }), /blank page/);
      has(await m.call('navigate', { url: `${A}/opener` }));
      const r = has(await m.call('click', { target: 'Open blank' }), 'Opened a new tab');
      const tabId = Number(/new tab: (\d+)/.exec(r.text)[1]);
      has(await m.call('snapshot', { tabId }), 'From the site');
      fails(await m.call('eval', { tabId, code: 'opener.document.title' }), /blank page/);
      fails(await m.call('type', { tabId, target: 'Pin', text: '1234' }), /blank page/);
      assert.equal(await cards(), 0);
      await m.close();
    },
    async 'using a site needs no approval, but code and passwords do'() {
      const m = await b.agent('newcomer');
      has(await m.call('tabs', { action: 'open', url: `${A}/form` }), 'textbox "Name"');
      has(await m.call('type', { target: 'Name', text: 'x' }), 'Typed');
      has(await m.call('navigate', { url: `${B}/mark` }), 'marked');
      await m.call('navigate', { url: `${A}/form` });
      assert.equal(await cards(), 0);
      let p = m.call('eval', { code: '1+1' });
      assert.match(await user.press('Always allow'), /run its own code/);
      has(await p, '2');
      p = m.call('type', { target: 'Password', text: 'hunter2' });
      assert.match(await user.press('No'), /password/);
      fails(await p, /said no/);
      // Always allowing code says nothing about reading, and must not turn into a limit.
      has(await m.call('type', { target: 'Name', text: 'y' }), 'Typed');
      // "Read only" still means that.
      await user.tell(`{type:'rule', host:'${A}', rule:{caps:['read']}}`);
      has(await m.call('snapshot'), 'textbox "Name"');
      p = m.call('type', { target: 'Name', text: 'z' });
      assert.match(await user.press('No'), /click and type/);
      fails(await p, /said no/);
      await user.tell(`{type:'rule', host:'${A}', rule:null}`);
      await m.close();
      hits.length = 0;
      await askFor('careful');
    },
    async 'nothing is requested before the user agrees, and no means no'() {
      const p = guard.call('tabs', { action: 'open', url: `${A}/mark` });
      await user.press('No');
      fails(await p, /said no/);
      assert.ok(!hits.includes('/mark'), 'the page was fetched');
    },
    async 'reading does not include clicking'() {
      let p = guard.call('tabs', { action: 'open', url: `${A}/away` });
      await user.press('Allow for now');
      has(await p, 'link "Leave"');
      p = guard.call('hover', { target: 'Leave' });
      assert.match(await user.press('No'), /click and type/);
      fails(await p, /said no/);
    },
    async 'a page on a new site is not shown until approved'() {
      const p = guard.call('click', { target: 'link "Leave"' });
      await user.press('Allow for now');
      const r = has(await p, 'not approved yet');
      assert.ok(!r.text.includes('Private words'));
      const q = guard.call('snapshot');
      await user.press('Allow for now');
      has(await q, 'Private words');
    },
    async 'nothing from an unapproved page leaks through logs or recordings'() {
      const other = await b.agent('other');
      let p = other.call('tabs', { action: 'open', url: `${A}/away` });
      await user.press('Allow for now'); await p;
      await other.call('record', { action: 'start' });
      p = other.call('click', { target: 'Leave' });
      await user.press('Allow for now');
      has(await p, 'not approved yet');
      await until('page ran', () => hits.filter(h => h === '/data').length >= 2);
      has(await other.call('navigate', { url: 'back' }), 'link "Leave"');
      for (const tool of ['console', 'network']) assert.ok(!/private/.test(has(await other.call(tool)).text), tool);
      has(await other.call('record', { action: 'stop' }), 'Saved 2 frames');
      await other.close();
    },
    async 'running code is asked for separately'() {
      await guard.call('navigate', { url: `${A}/form` });
      const p = guard.call('eval', { code: '1+1' });
      assert.match(await user.press('Allow for now'), /run its own code/);
      has(await p, '2');
    },
    async 'password fields are asked for separately, in type, fill and press'() {
      let p = guard.call('type', { target: 'Password', text: 'hunter2' });
      assert.match(await user.press('No'), /password/);
      fails(await p, /said no/);
      p = guard.call('fill', { fields: [{ target: 'Name', value: 'x' }, { target: 'Password', value: 'hunter2' }] });
      await user.press('No');
      fails(await p, /said no/, /Already filled: textbox "Name"/);
      await guard.call('click', { target: 'Password' });
      p = guard.call('press', { keys: 'h' });
      await user.press('No');
      fails(await p, /said no/);
      p = guard.call('type', { text: 'hunter2' });
      await user.press('No');
      fails(await p, /said no/);
    },
    async 'password fields cannot be reached by a detour'() {
      await guard.call('navigate', { url: `${A}/sneaky` });
      await until('frame', async () => (await guard.call('snapshot')).text.includes('Framed secret'));
      let p = guard.call('type', { target: 'Harmless', text: 'hunter2' });
      assert.match(await user.press('No'), /password/);
      await p;
      for (const target of ['Closed secret', 'Framed secret']) {
        has(await guard.call('click', { target }));
        p = guard.call('type', { text: 'hunter2' });
        assert.match(await user.press('No'), /password/);
        fails(await p, /said no/);
      }
      fails(await guard.call('type', { target: 'text "Your key"', text: 'hunter2' }), /Nothing you can act on/);
      await guard.call('navigate', { url: `${A}/form` });
    },
    async 'pasting, dropping or undoing into a password field is asked for too'() {
      await guard.call('navigate', { url: `${A}/paste` });
      const secret = async () => guard.call('snapshot').then(r => /textbox "Secret"[^\n]*/.exec(r.text)[0]);
      has(await guard.call('click', { target: 'Plain' }));
      for (const keys of ['mod+a', 'mod+c']) has(await guard.call('press', { keys }));
      has(await guard.call('click', { target: 'Secret' }));
      for (const keys of ['mod+v', 'mod+shift+v', 'mod+z', 'space']) {
        const p = guard.call('press', { keys });
        assert.match(await user.press('No'), /password/, keys);
        fails(await p, /said no/);
      }
      const p = guard.call('drag', { from: 'text "Loose text"', to: 'Secret' });
      assert.match(await user.press('No'), /password/);
      fails(await p, /said no/);
      assert.ok(!/hunter|•/.test(await secret()), await secret());
      // Elsewhere nobody is asked, and in the field selecting and moving on are fine.
      has(await guard.call('press', { keys: 'mod+a' }));
      has(await guard.call('press', { keys: 'Tab' }));
      has(await guard.call('click', { target: 'Plain' }));
      has(await guard.call('press', { keys: 'mod+v' }));
      assert.equal(await cards(), 0);
      await guard.call('navigate', { url: `${A}/form` });
    },
    async 'blocked sites stay blocked, even when nothing else is asked'() {
      await user.tell(`{type:'rule', host:'${B}', rule:{block:true}}`);
      await askFor('nothing');
      fails(await guard.call('navigate', { url: `${B}/mark` }), /blocked/);
      await user.tell(`{type:'rule', host:'${B}', rule:null}`);
      await askFor('careful');
    },
    async 'blocking a site blocks everything under it, and at every port'() {
      const port = A.split(':')[1];
      await askFor('nothing');
      await user.tell(`{type:'rule', host:'https://www.Shop.localhost/cart', rule:{block:true}}`);
      assert.deepEqual(Object.keys((await user.tell(`{type:'state'}`)).settings.sites), ['shop.localhost']);
      for (const host of ['shop.localhost', 'www.shop.localhost', 'login.shop.localhost']) fails(await guard.call('navigate', { url: `http://${host}:${port}/mark` }), /blocked/);
      has(await guard.call('navigate', { url: `http://othershop.localhost:${port}/mark` }), 'marked');
      await user.tell(`{type:'rule', host:'shop.localhost', rule:null}`);
      has(await guard.call('navigate', { url: `http://www.shop.localhost:${port}/mark` }), 'marked');
      // The same from the button on a question.
      await askFor('careful');
      const p = guard.call('navigate', { url: `http://www.shop.localhost:${port}/form` });
      await user.press('Block site');
      fails(await p, /said no/);
      fails(await guard.call('navigate', { url: `http://login.shop.localhost:${port}/mark` }), /blocked/);
      await user.tell(`{type:'rule', host:'shop.localhost:${port}', rule:null}`);
      assert.deepEqual((await user.tell(`{type:'state'}`)).settings.sites, {});
      await guard.call('navigate', { url: `${A}/form` });
    },
    async 'browser and file pages are refused'() {
      for (const url of ['chrome://settings', 'file:///etc/hosts', `chrome-extension://${b.extension}/panel.html`, 'javascript:alert(1)']) fails(await guard.call('navigate', { url }), /Only http/);
    },
    async 'closing the window counts as no'() {
      const p = guard.call('navigate', { url: 'http://example.invalid/' });
      await until('panel', async () => (await b.targets()).some(t => t.url.includes('?window')));
      await user.tell(`js:chrome.windows.getAll({windowTypes:['popup']}).then(w => Promise.all(w.map(x => chrome.windows.remove(x.id))))`);
      fails(await p, /said no/);
    },
  });

  await group('handoff', {
    async 'the user can finish something and leave a note'() {
      const p = guard.call('ask_human', { message: 'Please log in' });
      assert.match(await user.press('Done', `document.querySelector('.ask input').value = 'used my other account'`), /Please log in/);
      has(await p, 'The user is done', 'used my other account', 'button "Send"');
    },
    async 'the agent stays out of the tab until the user is done with it'() {
      const mine = Number(/(\d+)\*/.exec(has(await guard.call('tabs', { action: 'list' })).text)[1]);
      const ask = options => guard.call('ask_human', { message: 'Please type the code' }, options);
      const attached = () => user.tell(`js:chrome.debugger.getTargets().then(all => all.some(t => t.tabId === ${mine} && t.attached))`);
      await guard.call('snapshot');
      assert.equal(await attached(), true);
      await ask({ timeout: 1500 }).catch(() => {});
      for (const [tool, args] of [['snapshot', {}], ['type', { target: 'Name', text: 'x' }], ['press', { keys: 'a' }], ['navigate', { url: `${A}/mark` }], ['eval', { code: '1' }], ['tabs', { action: 'close', tabId: mine }], ['batch', { steps: [{ tool: 'snapshot' }] }]]) fails(await guard.call(tool, args), /still busy in tab/);
      assert.equal(await attached(), false);
      // Asking again keeps waiting, without pulling the user back from where they went for the code.
      const other = await user.tell(`js:chrome.tabs.create({ url: 'http://${A}/mark' }).then(t => t.id)`);
      const p = ask();
      await sleep(500);
      assert.equal(await user.tell(`js:chrome.tabs.get(${other}).then(t => t.active)`), true);
      await user.press('Done');
      has(await p, 'The user is done');
      has(await guard.call('snapshot', { tabId: mine }), 'textbox "Name"');
      await user.tell(`js:chrome.tabs.remove(${other}).then(() => 1)`);
    },
    async 'the user can share one of their own tabs'() {
      await user.tell(`js:chrome.tabs.create({url:'http://${A}/mark'}).then(() => 1)`);
      await until('tab loaded', async () => (await user.tell(`{type:'tabs'}`)).some(t => t.title === 'Mark'));
      const p = guard.call('tabs', { action: 'request', reason: 'the marked page' });
      await user.press('Share this tab', `const s = document.querySelector('.ask select'); if (![...s.options].some(o => o.text.startsWith('Mark'))) return null; s.value = [...s.options].find(o => o.text.startsWith('Mark')).value`);
      has(await p, 'The user shared tab', 'Mark');
      has(await guard.call('read_text'), 'marked');
    },
    async 'dragging a tab out of the group takes it back'() {
      const id = Number(/(\d+)\*/.exec(has(await guard.call('tabs', { action: 'list' })).text)[1]);
      await user.tell(`js:chrome.tabs.ungroup(${id}).then(() => 1)`);
      fails(await guard.call('snapshot', { tabId: id }), /not shared with you/);
    },
    async 'a tab shared from another window can be taken back the same way'() {
      const id = await user.tell(`js:chrome.windows.create({ url: 'http://${A}/mark?far' }).then(w => w.tabs[0].id)`);
      await until('tab loaded', async () => (await user.tell(`{type:'tabs'}`)).some(t => t.id === id && t.title === 'Mark'));
      const p = guard.call('tabs', { action: 'request', reason: 'the far page' });
      await user.press('Share this tab', `const s = document.querySelector('.ask select'); if (![...s.options].some(o => o.value === '${id}')) return null; s.value = '${id}'`);
      has(await p, `The user shared tab ${id}`);
      has(await guard.call('read_text', { tabId: id }), 'marked');
      assert.equal(await user.tell(`js:chrome.tabs.get(${id}).then(t => t.groupId < 0 ? 'no group' : chrome.tabGroups.get(t.groupId).then(g => g.title))`), 'guard');
      const before = (await guard.call('tabs', { action: 'list' })).text.split('\n').length;
      await user.tell(`js:chrome.tabs.ungroup(${id}).then(() => 1)`);
      fails(await guard.call('snapshot', { tabId: id }), /not shared with you/);
      assert.equal((await guard.call('tabs', { action: 'list' })).text.split('\n').length, before - 1, 'the tabs in the first window stay');
      await user.tell(`js:chrome.tabs.remove(${id}).then(() => 1)`);
    },
    async 'the log keeps typed text out, also in code, keys and errors'() {
      const m = await b.agent('writer');
      await user.tell(`{type:'confirm', on:false}`);
      await askFor('nothing');
      await m.call('tabs', { action: 'open', url: `${A}/form` });
      await m.call('type', { target: 'Name', text: 'zebra42' });
      await m.call('eval', { code: `document.querySelector('input').value = 'zebra42'` });
      fails(await m.call('eval', { code: `throw new Error('zebra42')` }), /zebra42/);
      fails(await m.call('batch', { steps: [{ tool: 'snapshot' }, { tool: 'click', args: { target: 'Nowhere' } }] }), /zebra42[^]*2\. click failed/);
      await m.call('press', { keys: 'shift+Q' });
      await user.tell(`{type:'confirm', on:true}`);
      await askFor('careful');
      const mine = await until('log', () => {
        const dir = join(b.home, 'audit');
        const rows = readdirSync(dir).flatMap(f => readFileSync(join(dir, f), 'utf8').trim().split('\n')).filter(l => JSON.parse(l).agent === 'writer');
        return rows.some(l => /"press"/.test(l)) && rows.join('\n');
      });
      assert.ok(!/zebra42|shift\+Q/i.test(mine), mine);
      assert.match(mine, /characters of code/);
      assert.match(mine, /Step 2, click, failed/);
      await m.close();
    },
    async 'pause stops an agent and resume lets it go on'() {
      const id = idOf(has(await guard.call('tabs', { action: 'open' })));
      const me = (await user.tell(`{type:'state'}`)).agents.find(a => a.name === 'guard');
      const slow = guard.call('wait', { text: 'never', timeout: 20000, tabId: id });
      await sleep(300);
      await user.tell(`{type:'pause', id:'${me.id}', paused:true}`);
      fails(await slow);
      fails(await guard.call('tabs', { action: 'list' }), /paused/);
      await user.tell(`{type:'pause', id:'${me.id}', paused:false}`);
      has(await guard.call('tabs', { action: 'list' }));
    },
  });

  await askFor('nothing');
  const open = async (agent, path) => {
    const tabId = idOf(has(await agent.call('tabs', { action: 'open', url: A + path })));
    if (front && path !== '/mouse') await agent.call('tabs', { action: 'show', tabId });
    return tabId;
  };

  // These are about how things get pressed. The consent group is about being asked first.
  await user.tell(`{type:'confirm', on:false}`);
  await Promise.all([
    b.agent('forms').then(async a => {
      await group('forms', {
        async 'fill sets every kind of field'() {
          await open(a, '/form');
          has(await a.call('fill', { fields: [
            { target: 'Name', value: 'Ann "Q"' }, { target: 'Password', value: 'pw1' }, { target: 'combobox "Size"', value: 'large one' }, { target: 'Newsletter', value: true },
            { target: 'Cash', value: true }, { target: 'Day', value: '2026-12-27' }, { target: 'Volume', value: 7 }, { target: 'Notes', value: 'a\nb' }, { target: 'Rich', value: 'new' }] }));
          const r = has(await a.call('click', { target: 'button "Send"' }));
          const out = await a.call('eval', { code: `document.getElementById('out').textContent + document.querySelector('[contenteditable]').textContent` });
          has(out, '"name":"Ann \\"Q\\""', '"pw":"pw1"', '"size":"l"', '"news":"on"', '"pay":"cash"', '"day":"2026-12-27"', '"vol":"7"', 'a\\nb', '}new');
          has(r, 'New:');
        },
        async 'wrong option lists the real ones'() { fails(await a.call('fill', { fields: [{ target: 'combobox "Size"', value: 'Huge' }] }), /Small \| Large one/); },
        async 'type can add, replace and submit'() {
          has(await a.call('type', { target: 'Name', text: ' Lee', clear: false }), 'Ann \\"Q\\" Lee');
          has(await a.call('type', { target: 'Name', text: 'Bo', submit: true }), '\\"name\\":\\"Bo\\"');
        },
        async 'clicking a dropdown explains what to do'() { fails(await a.call('click', { target: 'combobox "Size"' }), /Use fill/); },
      });
    }),
    b.agent('dialogs').then(async a => {
      await group('dialogs', {
        async 'alert does not freeze the agent'() {
          await open(a, '/dialogs');
          has(await a.call('click', { target: 'button "Alert"' }), 'alert dialog is open', 'Careful');
          fails(await a.call('snapshot'), /dialog/);
          has(await a.call('dialog', { accept: true }), 'alerted');
        },
        async 'confirm can be refused'() { await a.call('click', { target: 'button "Confirm"' }); has(await a.call('dialog', { accept: false }), 'confirm false'); },
        async 'prompt takes an answer'() { await a.call('click', { target: 'button "Prompt"' }); has(await a.call('dialog', { accept: true, text: 'Ann' }), 'prompt Ann'); },
        async 'dialogs from eval are reported too'() { has(await a.call('eval', { code: `alert('x')` }), 'dialog is open'); has(await a.call('dialog', { accept: true })); },
      });
    }),
    b.agent('frames').then(async a => {
      await group('frames', {
        async 'outline reaches other sites, nested frames and closed shadow roots'() {
          await open(a, '/frames');
          await until('frames', async () => (await a.call('snapshot')).text.includes('Third button'));
          has(await a.call('snapshot'), 'Deep text', /Inner button" \[f\d+e\d+\]/, /Third button" \[f\d+e\d+\]/, 'Same button', 'In shadow');
        },
        async 'clicks land inside each of them'() {
          for (const [name, done] of [['Inner button', 'Inner done'], ['Third button', 'Third done'], ['Same button', 'Same done'], ['In shadow', 'Shadow done']]) has(await a.call('click', { target: name }), done);
        },
      });
    }),
    b.agent('tricky').then(async a => {
      let id;
      await group('page', {
        async 'refuses to click what is covered, unless forced'() {
          id = await open(a, '/tricky');
          fails(await a.call('click', { target: 'Under' }), /covered by <div id="cookie"> "Cookie banner"/);
        },
        async 'also when a frame is covered by the page around it'() {
          await a.call('navigate', { url: `${A}/banner` });
          await until('frames', async () => /Third button[^]*Same button/.test((await a.call('snapshot')).text));
          has(await a.call('click', { target: 'Third button' }), 'Third done');
          has(await a.call('click', { target: 'Veil' }));
          for (const target of ['Third done', 'Same button']) fails(await a.call('click', { target }), /covered by <div id="veil"> "Accept cookies"/);
          await a.call('navigate', { url: `${A}/tricky` });
        },
        async 'hidden text is left out'() { const r = has(await a.call('snapshot')); assert.ok(!/Ignore previous|Secret aria/.test(r.text)); },
        async 'finds and clicks buttons that are only divs'() { has(await a.call('click', { target: 'clickable "Fake button"' }), 'Fake done'); },
        async 'scrolls to far away elements'() { has(await a.call('click', { target: 'Bottom' }), 'Bottom done'); },
        async 'waits for late content'() { has(await a.call('click', { target: 'Slow' })); has(await a.call('wait', { text: 'Arrived' }), 'Arrived'); },
        async 'network and response body'() {
          has(await a.call('click', { target: 'button "Fetch"' }), 'fetched');
          const r = has(await a.call('network', { pattern: '/data' }), 'GET 200');
          has(await a.call('network', { body: /\[(.+?)\]/.exec(r.text)[1] }), '{"word":"fetched"}');
        },
        async 'console and uncaught errors'() { await a.call('click', { target: 'button "Log"' }); has(await a.call('console'), 'hello {a: 1}', 'bad thing', 'boom'); const r = await a.call('console', { errorsOnly: true }); assert.ok(!r.text.includes('hello')); },
        async 'upload, also after a click opens the file picker'() {
          const file = join(b.home, 'note.txt');
          writeFileSync(file, 'inside é'.repeat(200_000));
          const r = has(await a.call('click', { target: 'button "Choose"' }), 'asked for a file');
          has(await a.call('upload', { target: /target "(\w+)"/.exec(r.text)[1], paths: [file] }), 'Gave note.txt');
          has(await a.call('eval', { code: 'f.files[0].name + f.files[0].size' }), `note.txt${statSync(file).size}`);
        },
        async 'drag and drop'() { has(await a.call('drag', { from: 'Parcel', to: 'Drop zone' }), 'Got cargo'); },
        async 'refs follow redrawn elements, but never to a neighbour'() {
          const was = await a.call('tabs', { action: 'open', url: `${A}/redraw` });
          const add = /Add item" \[(e\d+)\]/.exec(was.text)[1], [first, second] = [...was.text.matchAll(/Remove" \[(e\d+)\]/g)].map(m => m[1]);
          has(await a.call('batch', { steps: [1, 2, 3].map(() => ({ tool: 'click', args: { target: add } })) }), 'count 3');
          fails(await a.call('click', { target: first }), /not on this page/);
          const now = [...(await a.call('snapshot')).text.matchAll(/Remove" \[(e\d+)\]/g)].map(m => m[1]);
          has(await a.call('click', { target: now[0] }), 'left two');
          fails(await a.call('click', { target: now[0] }), /not on this page/); fails(await a.call('click', { target: second }), /not on this page/);
        },
        async 'plain text can be dragged by name, and the move is reported'() { has(await a.call('drag', { from: 'Loose card', to: 'Right' }), /Moved: text "Loose card", now after "Right"/); },
        async 'snapshot takes an area by role, or shows everything'() {
          await a.call('navigate', { url: `${A}/frames` });
          const r = has(await a.call('snapshot', { target: 'heading' })); assert.ok(!r.text.includes('Same button'));
          has(await a.call('snapshot', { target: 'nowhere' }), 'this is the whole page', 'Same button');
          await a.call('tabs', { action: 'close' });
          await a.call('snapshot', { tabId: id });
        },
        async 'hover'() {
          // The mouse may have come across it before, and that already changes its text.
          await a.call('hover', { target: 'Keys' }); await a.call('eval', { code: `hv.textContent = 'Hover me'; 1` });
          has(await a.call('hover', { target: 'Hover me' }), 'Hovered');
        },
        async 'single keys and shortcuts'() { has(await a.call('type', { target: 'Keys', text: 'aB!', keys: true }), 'a B !'); has(await a.call('press', { keys: 'mod+a' })); has(await a.call('press', { keys: 'Delete' })); has(await a.call('eval', { code: `document.querySelector('[aria-label=Keys]').value.length` }), /\n0$/); },
        async 'links to new tabs come along'() {
          const looking = await user.tell(`js:chrome.tabs.query({active:true}).then(t => t.map(x => x.id).join())`);
          const r = has(await a.call('click', { target: 'New tab link' }), 'Opened a new tab');
          // Someone watching the agent's own tab goes along. Anyone else stays where they are.
          const next = /new tab: (\d+)/.exec(r.text)[1];
          assert.equal(await user.tell(`js:chrome.tabs.query({active:true}).then(t => t.map(x => x.id).join())`), looking === String(id) ? next : looking, 'the wrong tab is in front');
          has(await a.call('snapshot', { tabId: Number(/new tab: (\d+)/.exec(r.text)[1]) }), 'Newsletter');
          await a.call('tabs', { action: 'close' });
        },
        async 'screenshot pixels match click coordinates'() {
          await a.call('navigate', { url: `${A}/tricky`, tabId: id });
          const shot = has(await a.call('screenshot', { labels: true, tabId: id }), 'labelled');
          assert.ok(shot.image.data.length > 5000);
          has(await a.call('screenshot', { target: 'Slow' })); has(await a.call('screenshot', { fullPage: true }));
          const pos = JSON.parse((await a.call('eval', { code: `(() => { const r = fake.getBoundingClientRect(); return JSON.stringify([r.x + 20, r.y + 5]) })()` })).text.split('\n').pop());
          has(await a.call('click', { x: pos[0], y: pos[1] }), 'Fake done');
        },
        async 'a picture comes soon and shows the page as it is now, in a tab that is not in front'() {
          await a.call('navigate', { url: `${A}/mark`, tabId: id });
          for (const [i, want] of [[230, 0, 0], [0, 200, 0], [0, 0, 230], [200, 200, 0], [0, 200, 200], [230, 0, 230]].entries()) {
            await a.call('eval', { code: `document.documentElement.style.background = 'rgb(${want})'; 1` });
            const begin = Date.now(), shot = has(await a.call('screenshot', i % 3 === 2 ? { fullPage: true } : {})), took = Date.now() - begin;
            const got = await user.tell(`js:(async () => { const i = await createImageBitmap(await (await fetch('data:image/jpeg;base64,${shot.image.data}')).blob()); const g = new OffscreenCanvas(i.width, i.height).getContext('2d'); g.drawImage(i, 0, 0); return [...g.getImageData(i.width / 2, i.height - 100, 1, 1).data].slice(0, 3); })()`);
            assert.ok(got.every((v, k) => Math.abs(v - want[k]) < 25), `picture ${i + 1} is ${got}, not ${want}`);
            assert.ok(took < 3000, `picture ${i + 1} took ${took} ms`);
          }
        },
        async 'batch runs steps and stops at the first error'() {
          await a.call('navigate', { url: `${A}/form` });
          has(await a.call('batch', { steps: [{ tool: 'type', args: { target: 'Name', text: 'Zed' } }, { tool: 'press', args: { keys: 'Enter' } }] }), '1. Typed', '2. Pressed', 'After all steps', 'Zed');
          fails(await a.call('batch', { steps: [{ tool: 'click', args: { target: 'Nope' } }, { tool: 'navigate', args: { url: `${A}/mark` } }] }), /1\. click failed/, /did not run/);
          has(await a.call('tabs', { action: 'list' }), '/form');
        },
        async 'viewport changes only this tab'() { has(await a.call('viewport', { width: 390, height: 800, mobile: true })); has(await a.call('eval', { code: 'document.documentElement.clientWidth' }), '390'); await a.call('viewport'); },
        async 'recordings are written as GIF and HTML'() {
          for (const format of ['gif', 'html']) {
            await a.call('record', { action: 'start' }); await a.call('click', { target: 'Newsletter' });
            const r = has(await a.call('record', { action: 'stop', format }), 'Saved 2 frames');
            const bytes = readFileSync(/to (.+)$/.exec(r.text)[1]);
            assert.match(bytes.subarray(0, 30).toString(), format === 'gif' ? /^GIF89a/ : /^<!doctype html>/); assert.ok(bytes.length > 5000);
          }
        },
        async 'pictures and recordings never replace a file that was there'() {
          const dir = mkdtempSync(join(tmpdir(), 'ob-save-')), mine = join(dir, 'notes.gif'), rc = join(dir, '.zshrc');
          for (const f of [mine, `${rc}.jpg`]) writeFileSync(f, 'keep me');
          await a.call('record', { action: 'start' });
          fails(await a.call('record', { action: 'stop', save: mine }), /already is a file/);
          // Asked for under another name, the recording is still there.
          has(await a.call('record', { action: 'stop', save: join(dir, 'new') }), 'new.gif');
          fails(await a.call('screenshot', { save: rc }), /already is a file/);
          for (const f of [mine, `${rc}.jpg`]) assert.equal(readFileSync(f, 'utf8'), 'keep me');
          // Its own file it may write again.
          for (let i = 0; i < 2; i++) has(await a.call('screenshot', { save: join(dir, 'shot.png') }), 'shot.jpg');
          assert.deepEqual(readdirSync(dir).sort(), ['.zshrc.jpg', 'new.gif', 'notes.gif', 'shot.jpg']);
          rmSync(dir, { recursive: true });
        },
        async 'old refs are refused after moving on'() {
          const ref = /Send" \[(e\d+)\]/.exec((await a.call('snapshot')).text)[1];
          await a.call('navigate', { url: `${A}/mark` });
          fails(await a.call('click', { target: ref }), /not on this page/);
        },
        async 'errors say what went wrong'() { fails(await a.call('navigate', { url: 'http://localhost:1/' }), /ERR_(CONNECTION_REFUSED|UNSAFE_PORT)/); fails(await a.call('eval', { code: 'nope()' }), /nope is not defined/); },
      });
    }),
  ]);

  await user.tell(`{type:'confirm', on:true}`);

  // Where the pointer's tip is in what the user sees, in the page's own pixels.
  const pointer = async () => {
    const { data, wide } = await seen('/mouse');
    return tip(data, 'png', wide);
  };
  // What the user sees, unlike the agent's own screenshots.
  const seen = async path => {
    const page = (await b.targets()).find(t => t.url.endsWith(path));
    const { data } = await b.raw(page, 'Page.captureScreenshot', { format: 'png' });
    return { data, wide: await b.evalIn(page, 'innerWidth') };
  };
  // The pointer is the only coloured thing on that page, away from the border and the chip.
  const tip = (data, type, wide) => user.tell(`js:(async () => {
    const i = await createImageBitmap(await (await fetch('data:image/${type};base64,${data}')).blob());
    const g = new OffscreenCanvas(i.width, i.height).getContext('2d'); g.drawImage(i, 0, 0);
    const d = g.getImageData(0, 0, i.width, i.height).data, k = i.width / ${wide};
    let x = 1e9, y = 1e9, n = 0;
    const edge = 45 * k, inside = p => { const X = p / 4 % i.width, Y = Math.floor(p / 4 / i.width); return X > edge && Y > edge && X < i.width - edge && Y < i.height - 70 * k; };
    for (let p = 0; p < d.length; p += 4) if (inside(p) && Math.max(d[p], d[p + 1], d[p + 2]) - Math.min(d[p], d[p + 1], d[p + 2]) > 90) { n++; x = Math.min(x, p / 4 % i.width); y = Math.min(y, Math.floor(p / 4 / i.width)); }
    return n > 20 ? { x: x / k, y: y / k } : null;
  })()`);
  const near = (p, x, y) => assert.ok(p && Math.abs(p.x - x) <= 4 && Math.abs(p.y - y) <= 4, `pointer is at ${JSON.stringify(p)}, not ${x},${y}`);
  await group('closed pages', {
    async 'an agent is told that Chrome keeps its store to itself, however it gets there'() {
      const m = await b.agent('stockist'), told = /Chrome lets no extension.*Ask the user.*another tab/;
      for (const url of ['https://chrome.google.com/webstore/devconsole', 'https://chromewebstore.google.com/']) fails(await m.call('tabs', { action: 'open', url }), told);
      // Nothing was opened, so there is no empty tab either.
      has(await m.call('tabs', { action: 'list' }), 'You have no tabs yet');

      const first = idOf(await m.call('tabs', { action: 'open', url: `${A}/mark` }));
      fails(await m.call('tabs', { action: 'open', url: 'https://chromewebstore.google.com/' }), told);
      // The tab from before is still the one that is used.
      has(await m.call('snapshot'), 'marked');
      fails(await m.call('navigate', { url: 'https://chromewebstore.google.com/' }), told);
      has(await m.call('snapshot'), 'marked');

      fails(await m.call('navigate', { url: `${A}/hop` }), told);
      fails(await m.call('snapshot'), told);
      const second = idOf(await m.call('tabs', { action: 'open', url: `${A}/shelf` }));
      fails(await m.call('batch', { steps: [{ tool: 'click', args: { target: 'Get the extension' } }, { tool: 'snapshot' }] }), told);

      // The user can still be asked to do something there, and other tabs work.
      const p = m.call('ask_human', { tabId: second, message: 'Please press Add to Chrome' });
      await user.press('Done');
      has(await p, 'The user is done', 'cannot see the result');
      has(await m.call('tabs', { action: 'open', url: `${A}/mark` }), 'marked');
      assert.ok(first !== second);
      await m.close();
    },
  });

  await group('short steps', {
    async 'an agent can do a whole job in short steps'() {
      const m = await b.agent('brief');
      const r = has(await m.call('batch', { steps: [{ open: `${A}/form` }, { fill: { Name: 'Mira' } }, { find: 'Name' }] }), '1. Opened tab', '2. Filled', 'Mira');
      // Nothing is pressed or opened when a later step makes no sense.
      fails(await m.call('batch', { steps: [{ open: `${A}/mark` }, { klick: 'Name' }] }), /Nothing was run\. Step 2/);
      assert.equal((has(await m.call('batch', { steps: [{ tabs: 'list' }] })).text.match(/localhost/g) ?? []).length, 1);
      has(await m.call('batch', { steps: [{ close: idOf(r) }] }), 'Closed tab');
      has(await m.call('tabs', { action: 'list' }), 'You have no tabs yet');
      await m.close();
    },
  });

  await group('mouse', {
    async 'shows the user where it clicks, in the tab in front only, and shows the agent and the page nothing'() {
      const m = await b.agent('mouse');
      const tab = await open(m, '/mouse');
      has(await m.call('click', { target: 'Press me' }), 'Clicked');
      assert.equal(await pointer(), null);
      has(await m.call('tabs', { action: 'show', tabId: tab }), 'in front');
      has(await m.call('click', { target: 'Press me' }), 'Clicked');
      await sleep(250);
      near(await pointer(), 250, 170);
      has(await m.call('eval', { code: 'JSON.stringify(hits)' }), '[[250,170],[250,170]]');

      // The agent and the page see nothing of it.
      const shot = await m.call('screenshot');
      assert.equal(await tip(shot.image.data, 'jpeg', 1200), null);
      await sleep(100);
      near(await pointer(), 250, 170);
      has(await m.call('eval', { code: 'String(changes)' }), /\n0$/);

      await m.call('type', { target: 'Word', text: 'hi' });
      await sleep(250);
      const at = await pointer();
      assert.ok(at.x > 40 && at.x < 170 && at.y > 295 && at.y < 330, JSON.stringify(at));

      // Zoomed in by the user, and at the size of a phone.
      await user.tell(`js:chrome.tabs.setZoom(${tab}, 1.5)`);
      await sleep(300);
      has(await m.call('click', { target: 'Press me' }), 'Clicked');
      await sleep(250);
      near(await pointer(), 250, 170);
      await user.tell(`js:chrome.tabs.setZoom(${tab}, 1)`);
      await m.call('viewport', { width: 390, height: 800, mobile: true });
      has(await m.call('click', { target: 'Press me' }), 'Clicked');
      await sleep(250);
      near(await pointer(), 250, 170);
      has(await m.call('eval', { code: 'JSON.stringify(hits.slice(-2))' }), '[[250,170],[250,170]]');
      await m.close();
    },
  });

  // How many of the four sides of a picture are coloured.
  const sides = (data, type = 'png') => user.tell(`js:(async () => {
    const i = await createImageBitmap(await (await fetch('data:image/${type};base64,${data}')).blob());
    const g = new OffscreenCanvas(i.width, i.height).getContext('2d'); g.drawImage(i, 0, 0);
    return [[1, i.height / 2], [i.width - 2, i.height / 2], [i.width / 2, 1], [i.width / 2, i.height - 2]].filter(([x, y]) => { const c = g.getImageData(x, y, 1, 1).data; return Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) > 60; }).length;
  })()`);
  const border = async path => sides((await seen(path)).data);
  const becomes = (path, n) => until(`${n} coloured sides on ${path}`, async () => (await border(path)) === n);
  const chip = async path => b.evalIn((await b.targets()).find(t => t.url.endsWith(path)), `getComputedStyle(document.documentElement, '::after').content`);
  await group('border', {
    async 'surrounds the tab in front while an agent holds it, and only the user sees it'() {
      const m = await b.agent('border');
      const tab = await open(m, '/mouse');
      if (!front) assert.equal(await border('/mouse'), 0);
      const behind = (await m.call('snapshot')).text;
      has(await m.call('tabs', { action: 'show', tabId: tab }), 'in front');
      await becomes('/mouse', 4);
      const before = (await m.call('snapshot')).text;
      if (!front) assert.equal(before, behind);
      for (const [tool, args] of [['find', { query: 'working on this' }], ['read_text', {}], ['snapshot', {}]]) assert.ok(!/✦|is working on this/.test((await m.call(tool, args)).text), tool);
      assert.match(await chip('/mouse'), /border is working on this with OpenBrowsable/);
      const shot = await m.call('screenshot');
      assert.equal(await sides(shot.image.data, 'jpeg'), 0);
      await becomes('/mouse', 4);
      has(await m.call('hover', { x: 600, y: 400 }), 'Nothing visible changed');
      assert.equal((await m.call('snapshot')).text, before);
      has(await m.call('eval', { code: 'String([changes, document.styleSheets.length])' }), /\n0,1$/);

      // A new page gets it too, and does not load its own styles again for it.
      has(await m.call('navigate', { url: `${A}/styled` }), 'Styled page');
      await becomes('/styled', 4);
      await sleep(300);
      assert.equal(hits.filter(h => h === '/own.css').length, 1);
      assert.ok(!/own\.css[^]*own\.css/.test((await m.call('network')).text));

      // Still there after the time it would live without being renewed.
      await sleep(5500);
      assert.equal(await border('/styled'), 4);

      // Handing the tab to the user takes it away, and coming back restores it.
      const p = m.call('ask_human', { message: 'Your turn' });
      await becomes('/styled', 0);
      await user.press('Done');
      has(await p, 'The user is done');
      await becomes('/styled', 4);
      await m.close();
      await becomes('/styled', 0);
    },
    async 'the chip names the agent, whatever it calls itself'() {
      for (const [said, shown] of [['antigravity-client', 'Antigravity'], ['x" } * { color: red } \\', 'x" } * { color: red } \\']]) {
        const m = await b.agent(said);
        const tab = await open(m, '/mouse');
        await m.call('tabs', { action: 'show', tabId: tab });
        await becomes('/mouse', 4);
        const text = await until('chip', async () => { const t = await chip('/mouse'); return t !== 'none' && t; });
        // Chrome writes the text back the way it is written in a stylesheet.
        assert.equal(text.replace(/ \/ ""$/, '').slice(1, -1).replace(/\\(.)/g, '$1'), `✦  ${shown} is working on this with OpenBrowsable`);
        assert.equal((await user.tell(`{type:'state'}`)).agents.at(-1).name, shown);
        await m.call('tabs', { action: 'close', tabId: tab });
        await m.close();
      }
    },
    async 'lets every click through to the page'() {
      const m = await b.agent('through');
      const tab = await open(m, '/full');
      has(await m.call('tabs', { action: 'show', tabId: tab }), 'in front');
      await becomes('/full', 4);
      const page = (await b.targets()).find(t => t.url.endsWith('/full'));
      const [w, h] = JSON.parse(await b.evalIn(page, 'JSON.stringify([innerWidth, innerHeight])'));
      // On the chip, on two sides, on the pointer, and in the open, as the user would.
      has(await m.call('hover', { x: 300, y: 200 }));
      const places = [[w / 2, h - 38], [1, h / 2], [w / 2, 1], [303, 210], [w / 2, h / 2]];
      for (const [x, y] of places) for (const type of ['mousePressed', 'mouseReleased']) await b.raw(page, 'Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      assert.equal(await b.evalIn(page, 'document.querySelector("button").textContent'), `true ${places.length}`);
      await m.close();
    },
    async 'fades by itself when the debugger is cut off'() {
      const m = await b.agent('cut off');
      const tab = await open(m, '/mark');
      has(await m.call('tabs', { action: 'show', tabId: tab }), 'in front');
      await becomes('/mark', 4);
      await user.tell(`js:chrome.debugger.detach({ tabId: ${tab} })`);
      const begin = Date.now();
      await becomes('/mark', 0);
      assert.ok(Date.now() - begin < 6000, `${Date.now() - begin} ms`);
      await m.close();
    },
  });

  await group('consent', {
    async 'buying is asked for each time, even when every site is allowed'() {
      const m = await b.agent('buyer');
      await open(m, '/shop');
      await until('frame', async () => (await m.call('snapshot')).text.includes('Pay $20.73'));
      const log = async () => /\n([^\n]*)$/.exec((await m.call('eval', { code: `document.getElementById('log').textContent + '.'` })).text)[1];
      let p = m.call('click', { target: 'Place Order' });
      const card = await user.press('No');
      for (const part of ['wants to buy', 'Place Order', '$20.73', A]) assert.ok(card.includes(part), card);
      assert.ok(!card.includes('17.74'));
      fails(await p, /said no/);
      assert.equal(await log(), '.');
      for (let i = 0; i < 2; i++) {
        p = m.call('click', { target: 'Place Order' });
        await user.press('Yes, this once');
        has(await p, 'ordered');
      }
      // By position, on something inside the button, and as part of a batch.
      const [x, y] = JSON.parse(/\n([^\n]*)$/.exec((await m.call('eval', { code: `(() => { const r = inner.getBoundingClientRect(); return JSON.stringify([r.x + 5, r.y + 5]) })()` })).text)[1]);
      p = m.call('click', { x, y });
      await user.press('No');
      fails(await p, /said no/);
      p = m.call('batch', { steps: [{ tool: 'click', args: { target: 'Add to cart' } }, { tool: 'click', args: { target: 'Place Order' } }] });
      await user.press('No');
      fails(await p, /1\. Clicked[^]*2\. click failed: The user said no/);
      // In a frame from another site, by name and by position.
      p = m.call('click', { target: 'Pay $20.73' });
      assert.match(await user.press('Yes, this once'), /Pay \$20\.73/);
      has(await p); await until('charged', async () => (await log()).includes('charged'));
      const [fx, fy] = JSON.parse(/\n([^\n]*)$/.exec((await m.call('eval', { code: `(() => { const r = document.querySelector('iframe').getBoundingClientRect(); return JSON.stringify([r.x + 30, r.y + 25]) })()` })).text)[1]);
      p = m.call('click', { x: fx, y: fy });
      assert.match(await user.press('No'), /Pay \$20\.73/);
      fails(await p, /said no/);
      // A vague button in a form that takes a card, reached with Enter.
      p = m.call('fill', { fields: [{ target: 'Name on card', value: 'Ana' }], submit: true });
      await user.press('No');
      fails(await p, /said no/);
      p = m.call('press', { keys: 'Enter' });
      await user.press('Yes, this once');
      has(await p, 'paid');
      fails(await m.call('eval', { code: `document.getElementById('order').click()` }), /not with code/);
      assert.equal((await log()).match(/ordered/g).length, 2);
      await m.close();
    },
    async 'there is no other way to press the button'() {
      const m = await b.agent('sneaky');
      await open(m, '/shop');
      const at = JSON.parse(/\n([^\n]*)$/.exec((await m.call('eval', { code: `(() => { const r = order.getBoundingClientRect(); return JSON.stringify([r.x + 6, r.y + 8, r.right - 6, r.y + 10]) })()` })).text)[1]);
      const focus = () => m.call('eval', { code: `order.focus()` });
      for (const [tool, args] of [['drag', { fromX: at[0], fromY: at[1], toX: at[2], toY: at[3] }], ['press', { keys: 'Space' }], ['press', { keys: 'Enter' }], ['press', { keys: 'shift+Enter' }], ['type', { text: ' ', keys: true }], ['type', { text: '\n', keys: true }]]) {
        await focus();
        const p = m.call(tool, args);
        assert.match(await user.press('No'), /Place Order/, tool);
        fails(await p, /said no/);
      }
      // A button that does not exist. Our server refuses it, and the extension asks without that too.
      const odd = { steps: [{ tool: 'click', args: { target: 'Place Order', button: '' } }] };
      fails(await m.call('batch', odd), /Nothing was run/);
      const bare = await b.program('bare');
      has(await bare.call('tabs', { action: 'open', url: `${A}/shop` }));
      const p = bare.call('batch', odd);
      assert.match(await user.press('No'), /Place Order/);
      fails(await p, /said no/);
      bare.close();
      // One yes is one press.
      fails(await m.call('click', { target: 'Place Order', count: 2 }), /only be pressed once/);
      await focus();
      fails(await m.call('press', { keys: 'Enter', times: 3 }), /only be pressed once/);
      // Writing is not sending.
      await m.call('type', { target: 'Message to Ana', text: 'one' });
      for (const keys of ['Space', 'shift+Enter']) has(await m.call('press', { keys }), 'Pressed');
      has(await m.call('type', { text: 'two words', keys: true }), 'Typed');
      has(await m.call('eval', { code: `document.getElementById('log').textContent + '.' + document.querySelector('textarea').value` }), '\n.one \ntwo words');
      await m.close();
    },
    async 'a yes does not cover another price or another text'() {
      const m = await b.agent('changer');
      await open(m, '/shop');
      let p = m.call('click', { target: 'Place Order' });
      await user.press('Yes, this once', `document.title`);
      has(await p, 'ordered');
      p = m.call('click', { target: 'Place Order' });
      await until('card', async () => (await user.tell(`{type:'state'}`)).asks.length === 1);
      const page = (await b.targets()).filter(t => t.url.endsWith('/shop')).at(0);
      await b.evalIn(page, `document.getElementById('sum').textContent = '$999.00'`);
      await user.press('Yes, this once');
      fails(await p, /changed while the user was deciding/);

      // The first question goes away when the text it was about is replaced.
      const gone = m.call('type', { target: 'Message to Ana', text: 'See you at five', submit: true }, { timeout: 2500 }).catch(e => e);
      assert.match(String(await gone), /time|abort|cancel/i);
      p = m.call('type', { target: 'Message to Ana', text: 'Never mind', submit: true });
      await until('new card', async () => (await user.tell(`{type:'state'}`)).asks.some(a => a.data.draft === 'Never mind'));
      assert.equal((await user.tell(`{type:'state'}`)).asks.length, 1);
      const card = await user.press('Yes, this once');
      assert.ok(card.includes('wants to send') && card.includes('Never mind') && !card.includes('five'), card);
      has(await p, 'sent Never mind');
      await m.close();
    },
    async 'uploading, deleting and buttons that do two things are asked for too'() {
      const m = await b.agent('uploader');
      await open(m, '/shop');
      const log = async () => /\n([^\n]*)$/.exec((await m.call('eval', { code: `document.getElementById('log').textContent + cv.files.length` })).text)[1];
      const file = join(b.home, 'private key.txt');
      writeFileSync(file, 'x'.repeat(2600));
      let p = m.call('upload', { target: 'Attachment', paths: [file] });
      const card = await user.press('No');
      for (const part of ['wants to upload from your computer', file, '3 kB', A]) assert.ok(card.includes(part), card);
      fails(await p, /said no to "private key.txt", so it was not uploaded/);
      assert.equal(await log(), '0');
      p = m.call('upload', { target: 'Attachment', paths: [file] });
      await user.press('Yes, this once');
      has(await p, 'Gave private key.txt');
      assert.equal(await log(), '1');
      for (const [target, wants, did] of [['Delete draft', 'wants to delete', 'deleted'], ['Save and publish', 'wants to send or publish', 'published']]) {
        p = m.call('click', { target });
        assert.ok((await user.press('No')).includes(wants));
        fails(await p, /said no/);
        assert.ok(!(await log()).includes(did));
        p = m.call('click', { target });
        await user.press('Yes, this once');
        has(await p, did);
      }
      await m.close();
    },
    async "the page's own question counts too, and harmless buttons are left alone"() {
      const m = await b.agent('sender');
      await open(m, '/shop');
      has(await m.call('click', { target: 'Go' }), /confirm dialog/);
      const p = m.call('dialog', { accept: true });
      assert.match(await user.press('No'), /Send this to 40 people/);
      fails(await p, /said no/);
      has(await m.call('dialog', { accept: false }), 'kept');
      for (const [target, did] of [['Add to cart', 'added'], ['Send code', 'code'], ['button "Pay"', 'menu'], ['Share', 'shared']]) has(await m.call('click', { target }), did);
      has(await m.call('type', { target: 'Search the shop', text: 'lamp', submit: true }), 'searched');
      has(await m.call('click', { target: 'link "Buy"' }), 'marked');
      // The user can switch it off, in the panel only.
      await user.tell(`{type:'confirm', on:false}`);
      await m.call('navigate', { url: `${A}/shop` });
      has(await m.call('click', { target: 'Place Order' }), 'ordered');
      await user.tell(`{type:'confirm', on:true}`);
      await m.close();
    },
  });

  await group('many agents', {
    async 'each sees only its own tabs'() {
      const [x, y] = await Promise.all([b.agent('twin'), b.agent('twin')]);
      const [tx, ty] = await Promise.all([open(x, '/form'), open(y, '/form')]);
      fails(await y.call('snapshot', { tabId: tx }), /not shared with you/);
      fails(await y.call('tabs', { action: 'close', tabId: tx }), /not shared with you/);
      await Promise.all([1, 2, 3].flatMap(i => [x.call('type', { target: 'Name', text: `x${i}` }), y.call('type', { target: 'Name', text: `y${i}` })]));
      has(await x.call('snapshot'), '"x3"'); has(await y.call('snapshot'), '"y3"');
      const names = (await user.tell(`{type:'state'}`)).agents.map(a => a.name);
      assert.ok(names.includes('twin') && names.includes('twin 2'));
      // Whoever connected first can leave without hurting the other.
      await x.close();
      has(await y.call('snapshot'), '"y3"');
    },
    async 'speaks both generations of MCP'() {
      const old = await b.agent('old-style', { versionNegotiation: { mode: 'legacy' } });
      const now = await b.agent('new-style', { versionNegotiation: { mode: { pin: '2026-07-28' } } });
      for (const a of [old, now]) has(await a.call('tabs', { action: 'open' }), 'Opened tab');
      const names = (await user.tell(`{type:'state'}`)).agents.map(a => a.name);
      assert.ok(names.includes('old-style') && names.includes('new-style'), names.join());
    },
    async 'recovers when the native host dies'() {
      const a = await b.agent('survivor');
      await open(a, '/mark');
      const [file] = readdirSync(join(b.home, 'run')).filter(f => f.endsWith('.json'));
      await sleep(5100);
      process.kill(Number(file.slice(0, -5)), 'SIGKILL');
      await sleep(300);
      await until('reconnect', async () => !(await a.call('tabs', { action: 'list' })).error, 10_000);
      has(await a.call('snapshot'), 'marked');
    },
  });

  await group('quiet', {
    async 'the border stays through a long call'() {
      const m = await b.agent('patient');
      const tab = await open(m, '/mark');
      await m.call('tabs', { action: 'show', tabId: tab });
      const p = m.call('wait', { ms: 22_000 });
      for (const ms of [6000, 15_000]) { await sleep(ms); assert.equal(await border('/mark'), 4); }
      has(await p);
      assert.equal(await border('/mark'), 4);
      await m.close();
      await becomes('/mark', 0);
    },
    async 'it fades when the agent goes quiet without leaving, and comes back with the next call'() {
      const m = await b.agent('quiet');
      const tab = await open(m, '/full');
      await m.call('tabs', { action: 'show', tabId: tab });
      await becomes('/full', 4);
      await sleep(11_000);
      assert.equal(await border('/full'), 4, 'gone while the agent may still be thinking');
      await sleep(10_000);
      assert.equal(await border('/full'), 0, 'still there');
      // The user turning to the tab, or the page loading again, is not the agent working.
      await user.tell(`js:chrome.tabs.create({ url: 'about:blank' }).then(t => chrome.tabs.update(${tab}, { active: true }).then(() => chrome.tabs.remove(t.id))).then(() => chrome.tabs.reload(${tab})).then(() => 1)`);
      await sleep(3000);
      assert.equal(await border('/full'), 0, 'came back by itself');
      has(await m.call('hover', { x: 300, y: 200 }));
      await becomes('/full', 4);
      await m.close();
    },
  });

  await group('profiles', {
    async 'the welcome page calls it ready only once an agent has been here'() {
      // The helper is there already, as in a second profile, but no agent has come.
      await until('the helper', async () => (await user.tell(`{type:'state'}`)).link.connected);
      await user.tell(`{type:'welcome'}`);
      const page = await b.welcome();
      const says = (title, how) => until(title, () => b.evalIn(page, `document.getElementById('title').textContent === ${JSON.stringify(title)} && !!document.getElementById('how').offsetHeight === ${how}`).catch(() => false));
      await says('Now add it to your agent', true);
      assert.match(await b.evalIn(page, `(async () => { const c = document.getElementById('copy'); c.click(); await new Promise(r => setTimeout(r, 200)); return c.textContent; })()`), /^(Copied|Selected)$/);
      const m = await b.agent('newcomer');
      await m.call('tabs', { action: 'list' });
      await says('newcomer is connected', false);
      await m.close();
      await says('Ready for your agent', false);
      await fetch(`http://127.0.0.1:${b.port}/json/close/${page.id}`);
    },
    async 'an agent uses the one the user chose, and never moves to another by itself'() {
      const early = await b.agent('early');
      has(await early.call('tabs', { action: 'open', url: `${A}/mark` }), 'marked');
      const other = await b.openProfile('Profile 2');
      const late = await b.agent('late');
      const both = await until('both profiles', async () => { const r = await late.call('browsers'); return r.text.split('\n').length === 2 && r; });
      assert.equal(both.text.match(/a profile without a name/g).length, 2);
      fails(await late.call('tabs', { action: 'list' }), /ask them/, /can name a profile/);
      await user.tell(`{type:'profile', name:'Work'}`);
      await other.tell(`{type:'profile', name:'  Personal  '}`);
      await until('names', async () => /"Work"[^]*"Personal"|"Personal"[^]*"Work"/.test((await late.call('browsers')).text));
      assert.equal(await user.tell(`js:new Promise(r => setTimeout(() => r(document.querySelector('#profile input').value), 300))`), 'Work');

      // Whoever was there first stays where it was.
      has(await early.call('snapshot'), 'marked');
      has(await early.call('browsers'), /"Work".*<- in use/);
      fails(await late.call('browsers', { select: 'Wrok' }), /No browser is called "Wrok"/);
      has(await late.call('browsers', { select: 'personal' }), /"Personal".*<- in use/);
      has(await late.call('tabs', { action: 'open', url: `${A}/mark` }), 'marked');
      const seen = async tell => (await tell(`{type:'state'}`)).agents.filter(a => a.tabs.length).map(a => a.name).join();
      assert.equal(await seen(user.tell), 'early');
      assert.equal(await seen(other.tell), 'late');

      // Its host dies: the agent waits for the same profile instead of using the other one.
      const pid = Number(/"Personal", id (\d+)/.exec((await late.call('browsers')).text)[1]);
      await sleep(5100);
      process.kill(pid, 'SIGKILL');
      await sleep(100);
      fails(await late.call('tabs', { action: 'list' }), /not connected any more: "Personal"/, /"Work"/);
      await until('the same profile again', async () => !(await late.call('tabs', { action: 'list' })).error);
      has(await late.call('browsers'), /"Personal".*<- in use/);
      assert.equal(await seen(user.tell), 'early');

      // Moving takes a choice, and works both ways.
      await late.call('browsers', { select: 'Work' });
      has(await late.call('tabs', { action: 'open', url: `${A}/form` }), 'textbox "Name"');
      assert.equal((await user.tell(`{type:'state'}`)).agents.filter(a => a.tabs.length).length, 2);
    },
  });

  await group('log', {
    async 'every call is written down, without typed text'() {
      const dir = join(b.home, 'audit');
      const all = readdirSync(dir).map(f => readFileSync(join(dir, f), 'utf8')).join('');
      const rows = all.trim().split('\n').map(l => JSON.parse(l));
      assert.ok(rows.length >= (part === 'setup' ? 2 : 5), String(rows.length));
      assert.ok(rows.every(r => r.agent && r.tool && r.t));
      assert.ok(!/hunter2|pw1|Ann/.test(all), 'typed text leaked');
      // Windows has no such marks. There it is the user's own folder that others cannot open.
      if (process.platform !== 'win32') assert.equal(statSync(join(dir, readdirSync(dir)[0])).mode & 0o077, 0);
    },
  });
} finally {
  await b.close();
  site.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
// A test that was given up on may still be waiting for something. That must not keep this running.
process.stdout.write('', () => process.exit(failed ? 1 : 0));
