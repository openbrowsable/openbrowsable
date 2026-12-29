// One per agent. Speaks MCP on stdio and forwards calls to the browser's host.
import { randomUUID } from 'node:crypto';
import { connect } from 'node:net';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { CLIENT_INFO_META_KEY, McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { HOME, LineDecoder, PROTOCOL, encodeLine, listBrowsers } from './protocol.mjs';
import { EXTENSION, STORE, VERSION, about, register } from './register.mjs';
import { longForm } from './steps.mjs';
import { INSTRUCTIONS, TOOLS } from './tools.mjs';

const CALL_TIMEOUT = 120_000;
const UPLOAD_LIMIT = 25 * 1024 * 1024;

// How long the extension may take to notice that the host is there: it looks every 30 seconds.
const FIRST_LINK = 35_000, RELINK = 3000;
let setupProblem = null;
const noBrowser = () => `No browser is connected. Ask the user to:
1. Open Chrome.
2. Add the OpenBrowsable extension if it is not there yet: ${STORE}
If it is there, its ID on chrome://extensions must be ${EXTENSION}. A copy with another ID cannot connect. They have to remove it and add the one from the store.
Then call this again. The extension connects by itself.${setupProblem ? `
Setting up the browser's side failed: ${setupProblem}. Ask the user to run "npx -y openbrowsable@latest install" in a terminal.` : `
If it still does not, "npx openbrowsable doctor" in a terminal shows what is missing.`}`;

// Right after the first setup the extension needs a moment, so the first call waits for it.
async function someBrowser(signal) {
  const end = Math.max(Date.now() + RELINK, (about().at ?? 0) + FIRST_LINK);
  while (!listBrowsers().length && Date.now() < end && !signal?.aborted) await new Promise(r => setTimeout(r, 200));
}

// The store updates the extension and npx updates this, each in its own time.
export function misfit({ protocol = 1, version }) {
  if (protocol === PROTOCOL) return null;
  return protocol > PROTOCOL
    ? `The OpenBrowsable extension (${version}) is newer than this server (${VERSION}). Ask the user to start you again with openbrowsable@latest.`
    : `The OpenBrowsable extension (${version}) is older than this server (${VERSION}). Chrome updates it by itself, usually within a few hours. Ask the user to restart Chrome and try again.`;
}

class Link {
  session = randomUUID();
  wanted = null;
  browser = null;
  socket = null;
  opening = null;
  waiting = new Map();
  seq = 0;

  choose() {
    const all = listBrowsers();
    if (!all.length) throw new Error(noBrowser());
    // Profiles have different logins, so an agent never moves to another one by itself.
    if (this.wanted) {
      const hit = all.find(b => keyOf(b) === keyOf(this.wanted));
      if (hit) return hit;
      throw new Error(`The browser profile you were using is not connected any more: ${called(this.wanted)}. Ask the user to open it again, or whether to use another one. Then pick that with browsers {select: "name or id"}:\n${describe(all)}`);
    }
    if (all.length === 1) return all[0];
    throw new Error(`Several browser profiles are open, each with its own logins. If the user has not said which one to use, ask them. Then pick it with browsers {select: "name or id"}:\n${describe(all)}${all.some(b => !b.profile) ? '\nThe user can name a profile in the OpenBrowsable panel, behind its toolbar icon.' : ''}`);
  }

  async open(client) {
    if (this.socket) return;
    this.opening ??= new Promise((done, fail) => {
      const browser = this.choose();
      if (misfit(browser)) throw new Error(misfit(browser));
      const socket = connect(browser.socket);
      const decoder = new LineDecoder();
      const timer = setTimeout(() => socket.destroy(new Error('The browser did not answer.')), 5000);
      socket.on('connect', () => socket.write(encodeLine({ type: 'hello', session: this.session, client })));
      socket.on('data', chunk => {
        for (const m of decoder.push(chunk)) {
          if (m.type === 'ready') {
            clearTimeout(timer);
            this.socket = socket;
            this.browser = this.wanted = browser;
            done();
          } else if (m.type === 'result') {
            this.waiting.get(m.id)?.(m);
          }
        }
      });
      socket.on('error', fail);
      socket.on('close', () => {
        clearTimeout(timer);
        if (this.socket && this.socket !== socket) return;
        this.socket = null;
        fail(new Error('The browser closed the connection.'));
        for (const finish of this.waiting.values()) finish({ ok: false, error: 'The browser disconnected during this call.' });
      });
    }).finally(() => { this.opening = null; });
    await this.opening;
  }

  async call(tool, args, client, signal) {
    await this.open(client);
    const id = ++this.seq;
    return new Promise(done => {
      const finish = m => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        this.waiting.delete(id);
        done(m);
      };
      const cancel = () => {
        this.socket?.write(encodeLine({ type: 'cancel', id }));
        finish({ ok: false, error: 'Cancelled.' });
      };
      const timer = setTimeout(() => {
        this.socket?.write(encodeLine({ type: 'cancel', id }));
        finish({ ok: false, error: `${tool} did not finish within ${CALL_TIMEOUT / 1000} seconds.` });
      }, CALL_TIMEOUT);
      this.waiting.set(id, finish);
      signal?.addEventListener('abort', cancel, { once: true });
      this.socket.write(encodeLine({ type: 'call', id, tool, args }));
    });
  }

  select(which) {
    const all = listBrowsers();
    const byId = all.filter(b => b.id === which);
    const hits = byId.length ? byId : all.filter(b => b.profile && b.profile.toLowerCase() === which.trim().toLowerCase());
    if (hits.length !== 1) throw new Error(`${hits.length ? 'Several profiles are' : 'No browser is'} called ${JSON.stringify(which)}. ${hits.length ? 'Use the id' : 'These are connected'}:\n${describe(all)}`);
    if (this.browser && keyOf(this.browser) !== keyOf(hits[0])) this.socket?.destroy();
    this.wanted = hits[0];
  }
}

const keyOf = b => b.key ?? b.id;
const called = b => (b.profile ? `"${b.profile}"` : 'a profile without a name');
const describe = all => all.map(b => `- ${called(b)}, id ${b.id} (${b.name ?? 'Browser'}, connected since ${new Date(b.startedAt).toLocaleTimeString()})`).join('\n');
const text = value => ({ content: [{ type: 'text', text: value }] });
const failure = value => ({ ...text(value), isError: true });

// Files are read here, not in the native host, so an agent running in a sandbox
// cannot use the browser to reach files it could not open itself.
async function loadFiles(paths) {
  let total = 0;
  const files = [];
  for (const path of paths) {
    const full = resolve(path);
    total += (await stat(full)).size;
    if (total > UPLOAD_LIMIT) throw new Error('Uploads are limited to 25 MB per call.');
    files.push({ name: basename(full), path: full, data: (await readFile(full)).toString('base64') });
  }
  return files;
}

// Pictures and recordings get the ending they should have, and never replace a file that
// was there before, whatever an agent was talked into. Its own it may write again.
const written = new Set();
const PICTURE = /^\.(?:jpe?g|png|webp|gif|html?)$/i;
export function fileFor(path, type) {
  const full = resolve(path), now = extname(full);
  if (now.toLowerCase() === `.${type}` || (type === 'jpg' && /^\.jpeg$/i.test(now))) return full;
  return `${PICTURE.test(now) ? full.slice(0, -now.length) : full}.${type}`;
}
const taken = full => { throw new Error(`There already is a file at ${full}, so nothing was saved. Choose another name.`); };
export function checkFree(path, type) {
  const full = fileFor(path, type);
  if (!written.has(full) && existsSync(full)) taken(full);
}
export async function save(path, type, data) {
  const full = path ? fileFor(path, type) : join(HOME, 'recordings', `${new Date().toISOString().replace(/[:.]/g, '-')}.${type}`);
  await mkdir(dirname(full), { recursive: true });
  try {
    await writeFile(full, data, { flag: written.has(full) ? 'w' : 'wx' });
  } catch (e) {
    if (e.code === 'EEXIST') taken(full);
    throw e;
  }
  written.add(full);
  return full;
}

const escape = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function replayPage(frames) {
  const steps = frames.map((f, i) => `<figure><figcaption><b>${i + 1}</b> ${escape(f.label)} <small>${escape(f.url)}</small></figcaption><img src="data:image/jpeg;base64,${f.data}"></figure>`).join('\n');
  return `<!doctype html><meta charset="utf-8"><title>OpenBrowsable replay</title><style>body{font:15px system-ui;max-width:1000px;margin:2rem auto;padding:0 1rem;background:#fafafa;color:#222}figure{margin:0 0 2rem}figcaption{margin-bottom:.5rem}small{color:#777}img{width:100%;border:1px solid #ddd;border-radius:6px}@media(prefers-color-scheme:dark){body{background:#181818;color:#eee}img{border-color:#444}}</style>\n${steps}\n`;
}

async function run(link, name, args, client, signal) {
  if (!link.socket) await someBrowser(signal);
  if (name === 'browsers') {
    if (args.select) link.select(args.select);
    const all = listBrowsers();
    if (!all.length) return failure(noBrowser());
    return text(all.map(b => describe([b]) + (link.wanted && keyOf(b) === keyOf(link.wanted) ? ' <- in use' : '')).join('\n'));
  }
  const { save: savePath, ...rest } = name === 'batch' ? longForm(args.steps) : args;
  if (name === 'upload') {
    rest.files = await loadFiles(args.paths);
    delete rest.paths;
  }
  // Before the call: a recording that has stopped cannot be saved a second time.
  if (savePath) checkFree(savePath, name === 'record' ? args.format ?? 'gif' : 'jpg');
  const reply = await link.call(name, rest, client, signal);
  if (!reply.ok) return failure(reply.error);
  const { content = [], recording } = reply.result;
  if (recording) {
    const html = recording.format === 'html';
    const file = await save(savePath, recording.format, html ? replayPage(recording.frames) : Buffer.from(recording.data, 'base64'));
    return text(`Saved ${recording.count} frames to ${file}`);
  }
  if (name === 'screenshot' && savePath) {
    const image = content.find(c => c.type === 'image');
    if (image) content.push({ type: 'text', text: `Saved to ${await save(savePath, 'jpg', Buffer.from(image.data, 'base64'))}` });
  }
  return { content };
}

// Whoever chose another folder set it up there with "openbrowsable install".
function setUp() {
  if (!process.env.OPENBROWSABLE_HOME) try { setupProblem = register().problems.join('; ') || null; } catch (e) { setupProblem = e.message; }
}

// Opens a page as an agent would, to see that everything works without having one.
export async function tryOut(url = 'https://example.com') {
  setUp();
  const link = new Link();
  const answer = await run(link, 'tabs', { action: 'open', url }, { name: 'openbrowsable try', version: VERSION }).catch(e => failure(e.message));
  console.log(answer.content[0].text);
  if (!answer.isError) {
    console.log('\nThis is what an agent gets. The tab is in front for ten seconds, with the border that shows an agent is using it.');
    await run(link, 'tabs', { action: 'show', tabId: Number(/tab (\d+)/.exec(answer.content[0].text)?.[1]) }, null);
    await new Promise(r => setTimeout(r, 10_000));
  }
  link.socket?.destroy();
  process.exitCode = answer.isError ? 1 : 0;
}

export function start() {
  setUp();
  const link = new Link();
  serveStdio(() => {
    const server = new McpServer({ name: 'openbrowsable', version: VERSION }, { instructions: INSTRUCTIONS });
    for (const [name, spec] of Object.entries(TOOLS)) {
      server.registerTool(name, {
        description: spec.description,
        inputSchema: z.object(spec.input),
        ...(spec.readOnly && { annotations: { readOnlyHint: true } }),
        // Claude Code loads tools only after searching for them. This one it has from the start.
        ...(spec.first && { _meta: { 'anthropic/alwaysLoad': true } }),
      }, async (args, ctx) => {
        // 2025 clients introduce themselves once, 2026 clients on every request.
        const who = ctx.mcpReq.envelope?.[CLIENT_INFO_META_KEY] ?? server.server.getClientVersion();
        const client = { name: process.env.OPENBROWSABLE_AGENT || who?.name || 'agent', version: who?.version };
        try {
          return await run(link, name, args, client, ctx.mcpReq.signal);
        } catch (e) {
          return failure(e.message);
        }
      });
    }
    server.server.onclose = () => link.socket?.destroy();
    return server;
  }, { onerror: e => console.error('openbrowsable:', e.message) });
}

