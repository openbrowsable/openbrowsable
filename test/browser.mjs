// Starts a throwaway Chrome with the extension, separate from the user's own.
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { LineDecoder, encodeLine } from '../host/protocol.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const cli = join(root, 'host/cli.mjs');
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function until(what, fn, ms = 10_000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await sleep(50);
  }
}

// TRACE=1 prints every call and every answer the "user" gives.
const began = Date.now();
const trace = (...a) => { if (process.env.TRACE) console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, ...a); };

export function serve(pages) {
  const server = createServer((req, res) => {
    const page = pages[new URL(req.url, 'http://x').pathname];
    if (!page) { res.writeHead(404); res.end('missing'); return; }
    if (page.to) { res.writeHead(302, { location: page.to }); res.end(); return; }
    res.writeHead(200, { 'content-type': page.type ?? 'text/html; charset=utf-8' });
    res.end(typeof page === 'function' ? page(req) : page.body ?? page);
  });
  // Tests use both localhost and 127.0.0.1, as two sites. Another program may already
  // have the same port on one of them, so take a port that is free on both.
  const twin = createServer((req, res) => server.emit('request', req, res));
  const listen = (on, port, host) => new Promise((yes, no) => { on.once('error', no); on.listen(port, host, () => { on.off('error', no); yes(); }); });
  return (async () => {
    for (let i = 0; i < 20; i++) {
      await listen(server, 0, '127.0.0.1');
      const { port } = server.address();
      try { await listen(twin, port, '::1'); } catch { await new Promise(r => server.close(r)); continue; }
      return { port, close: () => { server.close(); twin.close(); } };
    }
    throw new Error('No port is free on both 127.0.0.1 and ::1');
  })();
}

// fresh: a computer where nothing has been set up yet, with a home folder of its own.
export async function launch({ headed = false, size = '1200,900', home: shared, fresh = false } = {}) {
  const chrome = process.env.CHROME;
  if (!chrome) throw new Error('Set CHROME to a Chrome for Testing or Chromium binary: npx @puppeteer/browsers install chrome@stable');
  const dir = mkdtempSync(join(tmpdir(), 'ob-'));
  const env = { ...process.env, OPENBROWSABLE_HOME: shared ?? join(dir, 'home') };
  let profile = join(dir, 'profile');
  if (fresh) {
    env.HOME = env.USERPROFILE = join(dir, 'u');
    delete env.OPENBROWSABLE_HOME;
    delete env.XDG_CONFIG_HOME;
    profile = join(env.HOME, process.platform === 'darwin' ? 'Library/Application Support/Google/ChromeForTesting' : '.config/google-chrome-for-testing');
    mkdirSync(profile, { recursive: true });
  } else {
    execFileSync(process.execPath, [cli, 'install', '--browser-dir', profile], { env });
  }
  const flags = [
    ...(headed ? [] : ['--headless=new']), `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
    '--use-mock-keychain', '--site-per-process', '--disable-lcd-text', // or letters get coloured edges, and tests look for colours
    `--window-size=${size}`, '--disable-features=DisableLoadExtensionCommandLineSwitch', `--load-extension=${join(root, 'extension')}`,
  ];
  const child = spawn(chrome, [...flags, 'about:blank'], { env, stdio: 'ignore' });
  const clients = [];
  let second = null;
  const close = async () => {
    await Promise.all(clients.map(c => c.close().catch(() => {})));
    await second?.close();
    const gone = new Promise(r => child.once('exit', r));
    child.kill();
    await Promise.race([gone, sleep(5000)]);
    // Chrome's other processes end a moment later, and may still have or write files. What is left
    // after that is in the system's own folder for temporary files.
    for (let i = 0; i < 15; i++) try { rmSync(dir, { recursive: true, force: true }); break; } catch { await sleep(200); }
  };
  try {
    const port = await until('debug port', () => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { return null; } });
    const extension = execFileSync(process.execPath, [cli, 'id'], { env }).toString().trim();
    const home = env.OPENBROWSABLE_HOME ?? join(env.HOME, '.openbrowsable');
    // What tells Chrome where the helper is, and which extension may start it.
    const note = process.platform === 'win32' ? join(home, 'com.openbrowsable.host.json') : join(profile, 'NativeMessagingHosts/com.openbrowsable.host.json');
    if (!fresh) await until('native host', () => { try { execFileSync(process.execPath, [cli, 'doctor'], { env, stdio: 'ignore' }); return true; } catch { return false; } }, 15_000);

    const agent = async (name, extra) => {
      const client = new Client({ name, version: '1.0.0' }, extra);
      await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, 'mcp'], env, stderr: 'inherit' }));
      clients.push(client);
      const call = async (tool, args = {}, options) => {
        trace(name, '>', tool, JSON.stringify(args).slice(0, 120));
        const r = await client.callTool({ name: tool, arguments: args }, options);
        trace(name, '<', tool, JSON.stringify(r.content.map(c => c.text ?? c.type)).slice(0, 160));
        return { error: Boolean(r.isError), text: r.content.filter(c => c.type === 'text').map(c => c.text).join('\n'), image: r.content.find(c => c.type === 'image'), raw: r };
      };
      return { client, call, close: () => client.close() };
    };

    // Any program of the user can talk to the helper without our server, which would refuse
    // calls that make no sense. The extension has to hold on its own.
    const program = async name => {
      const run = join(home, 'run'), file = readdirSync(run).find(f => f.endsWith('.json'));
      const socket = connect(JSON.parse(readFileSync(join(run, file), 'utf8')).socket), decoder = new LineDecoder(), waiting = new Map();
      let seq = 0;
      await new Promise((done, fail) => {
        socket.on('error', fail);
        socket.on('connect', () => socket.write(encodeLine({ type: 'hello', session: `${name}-${process.pid}`, client: { name, version: '1' } })));
        socket.on('data', chunk => { for (const m of decoder.push(chunk)) m.type === 'ready' ? done() : waiting.get(m.id)?.(m); });
      });
      const call = async (tool, args = {}) => {
        const id = ++seq;
        const m = await new Promise(done => { waiting.set(id, done); socket.write(encodeLine({ type: 'call', id, tool, args })); });
        return { error: !m.ok, text: m.ok ? m.result.content.filter(c => c.type === 'text').map(c => c.text).join('\n') : m.error };
      };
      return { call, close: () => socket.end() };
    };

    // Plays the user: works the extension's own panel page.
    const targets = async () => (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const raw = (target, method, params) => new Promise((done, fail) => {
      const ws = new WebSocket(target.webSocketDebuggerUrl);
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params }));
      ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id !== 1) return; ws.close(); d.error ? fail(new Error(d.error.message)) : done(d.result); };
      ws.onerror = () => fail(new Error('socket'));
      ws.onclose = () => fail(new Error('the page closed'));
    });
    const evalIn = async (target, expression) => {
      const r = await raw(target, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
      return r.result.value;
    };
    // The page that asks whether agents may use this browser at all.
    const welcome = () => until('welcome page', async () => (await targets()).find(t => t.url === `chrome-extension://${extension}/welcome.html`));
    if (!fresh) {
      const page = await welcome();
      await until('welcome page is ready', () => evalIn(page, `chrome.runtime.sendMessage({ type: 'agree' }).then(() => true)`).catch(() => false));
      await fetch(`http://127.0.0.1:${port}/json/close/${page.id}`);
    }
    const panel = () => until('panel window', async () => (await targets()).find(t => t.url.startsWith(`chrome-extension://${extension}/panel.html?window`)));
    let mine = null; // the first profile's panel, once a second one has its own
    const user = {
      async press(label, before = '') {
        trace('user presses', label);
        const text = await until(`button ${label}`, async () => evalIn(await panel(), `(() => { const b = [...document.querySelectorAll('.ask button')].find(b => b.textContent === ${JSON.stringify(label)} && !b.disabled); if (!b) return null; const t = document.querySelector('.ask').innerText; ${before}; b.click(); return t; })()`).catch(() => null));
        trace('on the card:', JSON.stringify(text).slice(0, 160));
        return text;
      },
      async tell(message) {
        const all = await targets();
        let t = all.find(x => x.id === mine) ?? all.find(x => x.url === `chrome-extension://${extension}/panel.html`);
        if (!t) {
          await fetch(`http://127.0.0.1:${port}/json/new?chrome-extension://${extension}/panel.html`, { method: 'PUT' });
          t = await until('panel page', async () => (await targets()).find(x => x.url === `chrome-extension://${extension}/panel.html`));
          await until('panel ready', () => evalIn(t, 'typeof chrome.runtime?.sendMessage === "function"').catch(() => false));
        }
        mine = t.id;
        return evalIn(t, message.startsWith?.('js:') ? message.slice(3) : `chrome.runtime.sendMessage(${message}).then(r => r?.value)`);
      },
    };
    // A second profile in the same Chrome, with logins, tabs and an extension of its own.
    // Headless Chrome cannot do that, so there it is a second Chrome with the same host.
    const openProfile = async directory => {
      if (!headed) { second = await launch({ home }); return second.user; }
      await user.tell(`{type:'state'}`);
      const workers = async () => (await targets()).filter(t => t.type === 'service_worker' && t.url.includes(extension));
      const before = new Set((await workers()).map(t => t.id));
      spawn(chrome, [...flags, `--profile-directory=${directory}`, 'about:blank'], { env, stdio: 'ignore' });
      const worker = await until('second profile', async () => (await workers()).find(t => !before.has(t.id)));
      const known = new Set((await targets()).map(t => t.id));
      await until('second profile is ready', () => evalIn(worker, `chrome.tabs.create({ url: 'panel.html' }).then(() => 1)`).catch(() => false));
      const page = await until('its panel', async () => (await targets()).find(t => !known.has(t.id) && t.url.endsWith('/panel.html')));
      await until('its panel is ready', () => evalIn(page, 'typeof chrome.runtime?.sendMessage === "function"').catch(() => false));
      await evalIn(page, `chrome.runtime.sendMessage({ type: 'agree' }).then(() => 1)`);
      return { tell: message => evalIn(page, `chrome.runtime.sendMessage(${message}).then(r => r?.value)`) };
    };
    return { agent, program, user, welcome, env, profile, home, note, port, extension, targets, evalIn, raw, openProfile, close };
  } catch (e) {
    await close();
    throw e;
  }
}
