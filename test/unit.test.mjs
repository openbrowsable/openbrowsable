import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileFor, misfit } from '../host/mcp-server.mjs';
import { PROTOCOL, FrameDecoder, LineDecoder, encodeFrame, encodeLine, splitForChrome } from '../host/protocol.mjs';
import { longForm } from '../host/steps.mjs';
import { TOOLS } from '../host/tools.mjs';
import { byName, diff, line, outline, render, search, subtree } from '../extension/src/outline.js';
import { ASK, decide, expand, ruleFor, siteKey, siteOf, withRule } from '../extension/src/policy.js';

const event = { addListener() {} };
globalThis.chrome = { debugger: { onEvent: event, onDetach: event }, tabs: { onActivated: event }, windows: { onRemoved: event }, runtime: { getManifest: () => ({ name: 'Test' }) } };
const { parseKeys } = await import('../extension/src/input.js');
const { intent } = await import('../extension/src/consent.js');
const { nameOf } = await import('../extension/src/sessions.js');

test('buying and sending are recognised by what a button says', () => {
  const kinds = (kind, labels, more = {}) => { for (const l of labels) assert.equal(intent({ labels: [l], ...more }), kind, l); };
  kinds('buy', ['Place Order $20.73', 'Place your order', 'Buy now', 'Buy it now', 'Pay', 'Pay $5.00', 'Pay with PayPal', 'Confirm and pay', 'Complete purchase', 'Confirm booking', 'Complete reservation', 'Book now', 'Reserve', 'Donate', 'Place bid', 'Start free trial', 'Subscribe for $9', 'Continue - $12.99', 'Request to book', 'Request UberX', 'Request Comfort $13.30', 'Request ride', 'Confirm pickup', 'Confirm your ride', 'Send money', 'Submit payment', 'Order now', '🛒 Buy now',
    'Jetzt kaufen', 'Zahlungspflichtig bestellen', 'Payer', 'Passer la commande', 'Comprar', 'Realizar pedido', 'Finalizar compra', 'Acquista', 'Betalen', '注文を確定する', '立即购买', '결제하기', 'भुगतान करें']);
  kinds('send', ['Send', 'Send message', 'Resend', 'Send (⌘Enter)'.replace('⌘', 'Cmd'), 'Publish', 'Schedule send', 'Submit application', 'Submit review', 'Post job', 'Submit Job Post', 'Request a tour', 'Request Tour', 'Request access', 'Request a free quote', 'Request changes', 'Request', 'Senden', 'Envoyer', 'Enviar', 'Invia', '送信する', '发送']);
  kinds(null, ['Add to cart', 'Checkout', 'Proceed to checkout', 'Payment methods', 'PayPal', 'Search', 'Next', 'Continue', 'Submit', 'OK', 'Save', 'Cancel order', "Don't send", 'Send code', 'Resend OTP', 'Request a new code', 'Requests', 'Requested', 'Your trips', 'Confirm password', 'Confirm email', 'Send me a verification code', 'Sent', 'Sender', 'Postcode', 'Posts', 'Orders', 'Your orders', 'Order history', 'Booking details', 'Bookmark', 'Payload', 'View order', 'Edit payment', 'Reply', 'Share', 'Comment', 'Post', 'Compare', 'Buyers guide', 'How to pay', 'Learn how to book now', 'Compose', 'Filter by price $5 and up', 'Remove payment']);
  kinds('delete', ['Delete', 'Delete account', 'Yes, delete it', 'Permanently delete', 'Close account', 'Empty trash', 'Remove user', 'Konto löschen', 'Supprimer', '削除']);
  kinds('delete', ['Delete', 'Delete permanently'], { link: true });
  kinds(null, ['Delete a repository'], { link: true });
  kinds(null, ['Close', 'Undo delete', 'Deleted items', 'Remove item', 'Remove from cart', 'Empty', 'Clear all']);
  // A label that does two things is as serious as the more serious one.
  kinds('buy', ['Save and pay', 'Review & pay', 'Swipe to pay', 'Back this project', 'Subscribe', 'Join for $5/month']);
  kinds('send', ['Save and publish', 'Save & send', 'Tap to send']);
  kinds(null, ['Save and continue', 'Save & close', 'Back to cart', 'Terms & Conditions', 'Add and continue', 'Search and filter']);
  kinds('buy', ['Place order. By placing your order you agree to the terms of sale, the privacy notice and the return policy of the shop.']);
  // Words that only open something, until there is text to send.
  kinds('send', ['Reply', 'Post', 'Share', 'Comment', 'Submit', 'Post a job'], { draft: 'Hello there' });
  kinds(null, ['Post a job', 'Post an ad']);
  // A vague button next to card fields, or in a small dialog that says what it is about.
  kinds('buy', ['Submit', 'Confirm'], { card: true });
  kinds(null, ['Continue', 'Next'], { card: true });
  assert.equal(intent({ labels: ['Yes'], dialog: true, near: 'Pay $40 to Ana?' }), 'buy');
  assert.equal(intent({ labels: ['OK'], dialog: true, near: 'Post this to everyone?' }), 'send');
  assert.equal(intent({ labels: ['OK'], dialog: true, near: 'Your session is about to end.' }), null);
  assert.equal(intent({ labels: ['OK'], dialog: true, near: 'Delete this file? This cannot be undone.' }), 'delete');
  assert.equal(intent({ labels: ['OK'], dialog: true, near: 'Remove item from cart?' }), null);
  // Links open pages. A second name for the button counts as much as the first.
  kinds(null, ['Buy', 'Pay your bill', 'Send feedback', 'Donate'], { link: true });
  kinds('buy', ['Place your order'], { link: true });
  assert.equal(intent({ labels: ['Continue', 'Pay now'] }), 'buy');
  // Enter in a field without a button.
  assert.equal(intent({ field: 'Message to Ana', how: 'enter' }), 'send');
  assert.equal(intent({ field: 'Message Body', how: 'enter', draft: 'x' }), null);
  assert.equal(intent({ field: 'Notes', how: 'enter', draft: 'x' }), null);
  assert.equal(intent({ field: 'Notes', how: 'mod+enter', draft: 'x' }), 'send');
});

test('native frames survive being cut anywhere', () => {
  const messages = [{ a: 1 }, { text: 'héllo 🌍' }, { big: 'x'.repeat(5000) }];
  const bytes = Buffer.concat(messages.map(encodeFrame));
  for (const size of [1, 3, 7, 4096]) {
    const d = new FrameDecoder(), got = [];
    for (let i = 0; i < bytes.length; i += size) got.push(...d.push(bytes.subarray(i, i + size)));
    assert.deepEqual(got, messages);
  }
});

test('lines survive being cut inside a character', () => {
  const messages = [{ text: 'é🌍\n' }, { b: 2 }];
  const bytes = Buffer.from(messages.map(encodeLine).join(''));
  const d = new LineDecoder(), got = [];
  for (const b of bytes) got.push(...d.push(Buffer.from([b])));
  assert.deepEqual(got, messages);
});

test('messages to Chrome stay under 1 MB even when fully escaped', () => {
  const message = { data: '\u0001"\\'.repeat(400_000) };
  const parts = splitForChrome(message);
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(encodeFrame(p).length < 1024 * 1024);
  assert.deepEqual(JSON.parse(parts.map(p => p.data).join('')), message);
});

test('sites are matched by exact host first, then wildcard', () => {
  const sites = { 'a.example.com': { block: true }, '*.example.com': { caps: ['read'] } };
  assert.equal(ruleFor(sites, 'a.example.com').block, true);
  assert.deepEqual(ruleFor(sites, 'b.example.com').caps, ['read']);
  assert.deepEqual(ruleFor(sites, 'example.com').caps, ['read']);
  assert.equal(ruleFor(sites, 'notexample.com'), null);
  assert.equal(ruleFor(sites, 'example.com.evil.net'), null);
  assert.equal(ruleFor({}, 'constructor'), null);
});

test('what a rule forbids goes for the whole site, what it allows does not', () => {
  const kind = (sites, host) => { const r = ruleFor(sites, host); return !r ? 'none' : r.block ? 'block' : r.noAct ? 'look only' : r.caps.join(); };
  const sites = { 'bank.com': { block: true }, 'news.com': { caps: ['read'] }, 'shop.com': { caps: ['read', 'act', 'script'] }, 'ok.bank.com': { caps: ['read', 'act'] } };
  for (const host of ['bank.com', 'www.bank.com', 'login.bank.com', 'a.b.bank.com', 'bank.com.', 'bank.com:8443', 'www.bank.com:8443', 'login.bank.com:8443']) assert.equal(kind(sites, host), 'block', host);
  for (const host of ['mybank.com', 'bank.com.evil.net', 'bank.co']) assert.equal(kind(sites, host), 'none', host);
  assert.equal(kind(sites, 'ok.bank.com'), 'read,act', 'the user can still allow one part of it');
  assert.equal(kind(sites, 'www.news.com'), 'read');
  assert.equal(kind(sites, 'my.news.com'), 'look only');
  assert.equal(kind(sites, 'www.shop.com'), 'read,act,script');
  for (const host of ['users.shop.com', 'shop.com:8443']) assert.equal(kind(sites, host), 'none', host);
  // "Read only" on a site never lets an agent read the parts under it without asking.
  assert.equal(decide({ askFor: ASK.careful, sites }, [], 'my.news.com', 'read'), 'ask');
  assert.equal(decide({ askFor: ASK.normal, sites }, [], 'my.news.com', 'act'), 'ask');
  // Rules written before "www." was left out.
  assert.equal(kind({ 'www.bank.com': { block: true } }, 'login.bank.com'), 'block');
  assert.equal(kind({ '*.bank.com': { block: true } }, 'www.bank.com:8443'), 'block');
});

test('sites are written one way, whatever the user types', () => {
  for (const [typed, key] of [['bank.com', 'bank.com'], [' https://www.Bank.com/login?x=1 ', 'bank.com'], ['http://bank.com:80', 'bank.com'], ['bank.com:8443', 'bank.com:8443'], ['*.bank.com', '*.bank.com'], ['bücher.de', 'xn--bcher-kva.de'], ['localhost:3000', 'localhost:3000'], ['', null], ['two words', null], ['b*nk.com', null]]) assert.equal(siteKey(typed), key, typed);
  const sites = withRule({ 'www.a.com': { caps: ['read'] }, 'b.com': { block: true } }, 'https://a.com', { block: true });
  assert.deepEqual(sites, { 'b.com': { block: true }, 'a.com': { block: true } });
  assert.deepEqual(withRule(sites, 'www.a.com', null), { 'b.com': { block: true } });
});

test('only web pages count as sites', () => {
  assert.equal(siteOf('https://user:pw@example.com:8443/x'), 'example.com:8443');
  assert.equal(siteOf('about:blank'), '');
  for (const url of ['chrome://settings', 'file:///etc/passwd', 'javascript:alert(1)', 'chrome-extension://abc/panel.html', 'view-source:https://a.com', 'nonsense']) assert.equal(siteOf(url), null, url);
});

test('permission decisions', () => {
  const ask = { askFor: ASK.careful, sites: { 'bank.com': { block: true }, 'docs.com': { caps: ['read'] } } };
  assert.equal(decide(ask, undefined, 'new.com', 'read'), 'ask');
  assert.equal(decide(ask, ['act'], 'new.com', 'read'), 'ok');
  assert.equal(decide(ask, ['act'], 'new.com', 'script'), 'ask');
  assert.equal(decide(ask, ['read'], 'new.com', 'act'), 'ask');
  assert.equal(decide(ask, ['act'], 'docs.com', 'act'), 'ok');
  assert.equal(decide(ask, ['act'], 'bank.com', 'read'), 'block');
  const normal = { ...ask, askFor: ASK.normal, sites: { ...ask.sites, 'code.com': { caps: ['script'] } } };
  const kinds = host => ['read', 'act', 'script', 'secrets'].map(cap => decide(normal, [], host, cap)).join(' ');
  assert.equal(kinds('new.com'), 'ok ok ask ask');
  assert.equal(kinds('bank.com'), 'block block block block');
  assert.equal(kinds('docs.com'), 'ok ask ask ask', 'read only stays read only');
  assert.equal(kinds('code.com'), 'ok ok ok ask');
  assert.equal(decide({ ...ask, askFor: ASK.nothing }, [], 'bank.com', 'read'), 'block');
  assert.equal(decide({ ...ask, askFor: ASK.nothing }, [], 'new.com', 'script'), 'ok');
  assert.deepEqual(expand(['act']).sort(), ['act', 'read']);
});

const node = (nodeId, role, name, childIds = [], more = {}) => ({ nodeId: String(nodeId), backendDOMNodeId: nodeId, role: { value: role }, name: { value: name }, childIds: childIds.map(String), ...more });
const tree = kids => {
  const nodes = [node(1, 'RootWebArea', 'T', kids.filter(k => !k.under).map(k => +k.nodeId)), ...kids];
  for (const n of nodes) for (const c of n.childIds) nodes.find(x => x.nodeId === c).parentId = n.nodeId;
  return nodes;
};

test('outline drops wrappers and repeated text, keeps loose text', () => {
  const e = outline(tree([
    node(2, 'generic', '', [3, 5], {}), { ...node(3, 'button', 'Save', [4]), under: 1 }, { ...node(4, 'StaticText', 'Save'), under: 1 }, { ...node(5, 'StaticText', 'Total 5'), under: 1 },
  ]));
  assert.equal(render(e), '- button "Save" [e3]\n- "Total 5"');
});

test('outline marks click handlers without a role, but not big wrappers', () => {
  const e = outline(tree([
    node(2, 'generic', '', [3, 4]), { ...node(3, 'generic', '', [5]), under: 1 }, { ...node(4, 'button', 'Real'), under: 1 }, { ...node(5, 'StaticText', 'Fake button'), under: 1 },
  ]), { clickable: new Set([2, 3]) });
  assert.equal(render(e), '- clickable "Fake button" [e3]\n- button "Real" [e4]');
});

const item = (n, role, name, more = {}) => ({ key: `e${n}`, role, name, level: 0, actionable: role !== 'text', notes: [], ...more });

test('diff reports changed, new and gone', () => {
  const a = [item(1, 'button', 'Save'), item(2, 'text', 'old')];
  const b = [item(3, 'dialog', 'Sure?', { actionable: false }), item(1, 'button', 'Save', { notes: ['disabled'] })];
  assert.equal(diff(a, b), 'Changed:\n- button "Save" [e1] (disabled)\nNew:\n- dialog "Sure?"\nGone: text "old"');
  const abc = ['A', 'B', 'C', 'D'].map((n, i) => item(i, 'text', n));
  assert.equal(diff(abc, abc), '');
  assert.equal(diff(abc, [abc[0], abc[2], abc[3], abc[1]]), 'Moved: text "B", now after "D"');
  const swapped = [abc[0], abc[2], abc[1], abc[3]];
  assert.equal(diff(abc, swapped, { about: 'e1' }), 'Moved: text "B", now after "C"');
  assert.equal(diff(abc, swapped, { about: 'e2' }), 'Moved: text "C", now after "A"');
  const f = { notes: ['focused'] };
  assert.equal(diff([item(1, 'button', 'A', f), item(2, 'link', 'B')], [item(1, 'button', 'A'), item(2, 'link', 'B', f)]), 'Focus: link "B" [e2]');
});

test('naming an element prefers the exact name', () => {
  const all = [item(1, 'button', 'Save'), item(2, 'button', 'Save as'), item(3, 'link', 'Save'), item(4, 'text', 'Save')];
  assert.deepEqual(byName(all, 'button "Save"').map(e => e.key), ['e1']);
  assert.deepEqual(byName(all, 'Save').map(e => e.key), ['e1', 'e3']);
  assert.deepEqual(byName(all, 'save as').map(e => e.key), ['e2']);
  assert.deepEqual(byName(all, ''), []);
  const loose = [item(1, 'text', 'Order badges'), item(2, 'text', 'Order'), item(3, 'button', 'Badges')];
  assert.deepEqual(byName(loose, 'Order badges'), []);
  assert.deepEqual(byName(loose, 'Order badges', true).map(e => e.key), ['e1']);
  assert.deepEqual(byName(loose, 'badges', true).map(e => e.key), ['e3']);
});

test('search ranks the closest match first', () => {
  const all = [item(1, 'link', 'Help'), item(2, 'text', 'Checkout is easy'), item(3, 'button', 'Checkout')];
  assert.equal(search(all, 'checkout button')[0].key, 'e3');
  assert.deepEqual(search(all, 'zebra'), []);
});

test('subtree and size limit', () => {
  const all = [item(1, 'list', 'A'), item(2, 'link', 'x', { level: 1 }), item(3, 'list', 'B')];
  assert.deepEqual(subtree(all, 'e1').map(e => e.key), ['e1', 'e2']);
  assert.match(render(Array.from({ length: 100 }, (_, i) => item(i, 'link', 'name')), { maxChars: 500 }), /… \d+ more lines/);
  assert.equal(line(item(1, 'textbox', 'Name', { value: 'Ann' })), '- textbox "Name" [e1]: "Ann"');
});

test('keys', () => {
  assert.deepEqual(parseKeys('mod+a', true), { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 4, text: undefined, commands: ['selectAll'] });
  assert.equal(parseKeys('mod+a', false).modifiers, 2);
  assert.equal(parseKeys('shift+a').text, 'A');
  assert.equal(parseKeys('+').key, '+');
  assert.equal(parseKeys('ctrl++').modifiers, 2);
  assert.throws(() => parseKeys('hyper+a'));
});

test('every advertised tool exists in the extension and the reverse', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../extension/src/tools.js', import.meta.url), 'utf8');
  const made = [...source.matchAll(/^ {2}async (\w+)\(ctx/gm)].map(m => m[1]);
  assert.deepEqual([...made, 'browsers'].sort(), Object.keys(TOOLS).sort());
});

test('every link to the store leads to the extension the helper lets in', () => {
  const file = path => fileURLToPath(new URL(`../${path}`, import.meta.url));
  const id = execFileSync(process.execPath, [file('host/cli.mjs'), 'id']).toString().trim();
  for (const path of ['README.md', 'site/index.html']) {
    const links = [...readFileSync(file(path), 'utf8').matchAll(/chromewebstore\.google\.com\/detail\/([\w-]+)/g)].map(m => m[1]);
    assert.ok(links.length, path);
    for (const link of links) assert.equal(link, id, path);
  }
});

// What SECURITY.md promises. Pages an agent opens are loaded by Chrome, not by this code.
test('nothing in the helper or the extension goes to the network by itself', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const files = ['host', 'extension'].flatMap(d => readdirSync(join(root, d), { recursive: true }).map(f => join(root, d, f))).filter(f => /\.(m?js|html|css)$/.test(f));
  assert.ok(files.length > 20);
  for (const f of files) {
    // The one fetch() turns a picture that is already here into another format.
    const code = readFileSync(f, 'utf8').replaceAll('fetch(`data:image/jpeg;base64,', '');
    const found = code.match(/\bfetch\(|XMLHttpRequest|new (?:WebSocket|EventSource|WebTransport)|sendBeacon|importScripts|(?:node:|['"])(?:https?|http2|tls|dgram|dns)['"]|src="(?:https?:)?\/\/|<link[^>]+href="(?:https?:)?\/\/|@import|url\(['"]?(?:https?:)?\/\//g);
    assert.equal(found, null, `${f}: ${found}`);
  }
  // The only connections are to a local socket, by its path.
  const connects = readFileSync(join(root, 'host/mcp-server.mjs'), 'utf8').match(/\bconnect\([^)]*\)/g), listens = readFileSync(join(root, 'host/native-host.mjs'), 'utf8').match(/\.listen\([^)]*\)/g);
  assert.ok(connects.every(c => /socket/i.test(c)) && listens.every(l => /socket/i.test(l)), `${connects} ${listens}`);
});

test('the change log and the version belong together', () => {
  const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');
  const { version } = JSON.parse(read('package.json'));
  assert.equal(JSON.parse(read('extension/manifest.json')).version, version);
  assert.equal(JSON.parse(read('package-lock.json')).version, version);
  const { mcpName, name } = JSON.parse(read('package.json')), server = JSON.parse(read('server.json'));
  assert.deepEqual([server.name, server.version, ...server.packages.map(p => `${p.identifier}@${p.version}`)], [mcpName, version, `${name}@${version}`]);
  assert.ok(server.description.length <= 100);
  assert.ok(execFileSync(process.execPath, [fileURLToPath(new URL('scripts/changes.mjs', root)), version]).toString().length > 50);
});

test('agents get a name people know', () => {
  for (const [said, shown] of [['claude-code', 'Claude Code'], ['antigravity-client', 'Antigravity'], ['codex-mcp-client', 'Codex'], ['opencode', 'opencode'], ['My Agent', 'My Agent'], ['a\u202Eb\n c', 'a b c'], ['x'.repeat(50), `${'x'.repeat(29)}…`], ['', 'agent'], [undefined, 'agent']]) assert.equal(nameOf({ name: said }), shown);
  assert.equal(nameOf(undefined), 'agent');
});

test('sets up the browsers it finds, keeps the newest helper, and cleans up', { skip: process.platform === 'win32' }, () => {
  const user = mkdtempSync(join(tmpdir(), 'ob-user-')), at = (...p) => join(user, ...p);
  const browsers = process.platform === 'darwin' ? ['Library/Application Support/Google/Chrome', 'Library/Application Support/Chromium'] : ['.config/google-chrome', '.config/chromium'];
  const env = { ...process.env, HOME: user };
  delete env.OPENBROWSABLE_HOME;
  delete env.XDG_CONFIG_HOME;
  const cli = (...args) => execFileSync(process.execPath, ['host/cli.mjs', ...args], { env, stdio: 'pipe' }).toString();
  const note = i => at(browsers[i], 'NativeMessagingHosts/com.openbrowsable.host.json');
  const helper = at('.openbrowsable/host/native-host.mjs'), about = at('.openbrowsable/host/about.json'), launcher = at('.openbrowsable/native-host');
  try {
    for (const b of browsers) mkdirSync(at(b), { recursive: true });
    // A browser that cannot be set up does not stop the others.
    writeFileSync(at(browsers[0], 'NativeMessagingHosts'), 'in the way');
    cli('install');
    assert.ok(!existsSync(note(0)) && existsSync(note(1)));
    rmSync(at(browsers[0], 'NativeMessagingHosts'));
    cli('install');
    assert.equal(JSON.parse(readFileSync(note(0))).path, launcher);
    assert.equal(readFileSync(helper, 'utf8'), readFileSync('host/native-host.mjs', 'utf8'));

    const { node } = JSON.parse(readFileSync(about));
    writeFileSync(helper, '// from a newer version');
    writeFileSync(about, JSON.stringify({ version: '99.0.0', node }));
    cli('install');
    assert.equal(readFileSync(helper, 'utf8'), '// from a newer version');
    // Its Node is gone, so it could not start any more.
    writeFileSync(about, JSON.stringify({ version: '99.0.0', node: '/gone/node' }));
    cli('install');
    assert.ok(readFileSync(launcher, 'utf8').includes(process.execPath));
    assert.equal(readFileSync(helper, 'utf8'), readFileSync('host/native-host.mjs', 'utf8'));

    mkdirSync(at('.openbrowsable/audit'), { recursive: true });
    cli('uninstall');
    assert.deepEqual(readdirSync(at('.openbrowsable')), ['audit']);
    assert.ok(!existsSync(note(0)) && !existsSync(note(1)));
  } finally {
    rmSync(user, { recursive: true, force: true });
  }
});

test('saved files get the ending they should have', () => {
  for (const [path, type, wants] of [['/a/shot.png', 'jpg', '/a/shot.jpg'], ['/a/shot.JPEG', 'jpg', '/a/shot.JPEG'], ['/a/.zshrc', 'jpg', '/a/.zshrc.jpg'], ['/a/run.sh', 'html', '/a/run.sh.html'], ['/a/b.html', 'gif', '/a/b.gif'], ['/a/v1.2', 'gif', '/a/v1.2.gif']]) assert.equal(fileFor(path, type), resolve(wants));
});

test('the extension and the server count generations alike', () => {
  const inExtension = Number(/PROTOCOL = (\d+)/.exec(readFileSync('extension/src/bridge.js', 'utf8'))[1]);
  assert.equal(inExtension, PROTOCOL);
  assert.equal(misfit({ protocol: PROTOCOL }), null);
  assert.equal(JSON.parse(readFileSync('extension/manifest.json')).version, JSON.parse(readFileSync('package.json')).version);
});

test('the store listing fits the extension', () => {
  const listing = readFileSync('store/listing.md', 'utf8'), manifest = JSON.parse(readFileSync('extension/manifest.json'));
  assert.ok(manifest.description.length <= 132 && listing.includes(manifest.description));
  const explained = [...listing.split('**Why each permission is needed**')[1].split('**Are you using remote code?**')[0].matchAll(/^`(\w+)`$/gm)].map(m => m[1]);
  assert.deepEqual(explained.sort(), [...manifest.permissions].sort());
  assert.equal(manifest.host_permissions, undefined);
});

test('short steps mean the same as long ones', () => {
  const long = (...steps) => longForm(steps).steps.map(s => [s.tool, s.args]);
  assert.deepEqual(long(
    { open: 'localhost:3000' }, { fill: { Email: 'kim@example.com', e4: true }, submit: true }, { click: 'e5', count: 2 }, { click: [10, 20] }, { type: 'hi', target: 'e1' }, { press: 'Enter' },
    { wait: 'Saved' }, { wait: 500 }, { scroll: 'down', pages: 2 }, { scroll: 'e9' }, { drag: ['e1', 'e2'] }, { dialog: false }, { dialog: { accept: true, text: 'x' } }, { eval: '1 + 1' },
    { snapshot: true }, { snapshot: 'main' }, { snapshot: { interactive: true } }, { console: true, errorsOnly: true }, { network: '/api' }, { viewport: { width: 390 } }, { close: true }, { close: 7 },
  ), [
    ['tabs', { url: 'localhost:3000', action: 'open' }], ['fill', { fields: [{ target: 'Email', value: 'kim@example.com' }, { target: 'e4', value: true }], submit: true }], ['click', { target: 'e5', count: 2 }],
    ['click', { x: 10, y: 20 }], ['type', { text: 'hi', target: 'e1' }], ['press', { keys: 'Enter' }], ['wait', { text: 'Saved' }], ['wait', { ms: 500 }], ['scroll', { direction: 'down', pages: 2 }], ['scroll', { target: 'e9' }],
    ['drag', { from: 'e1', to: 'e2' }], ['dialog', { accept: false }], ['dialog', { accept: true, text: 'x' }], ['eval', { code: '1 + 1' }], ['snapshot', {}], ['snapshot', { target: 'main' }], ['snapshot', { interactive: true }],
    ['console', { errorsOnly: true }], ['network', { pattern: '/api' }], ['viewport', { width: 390 }], ['tabs', { action: 'close' }], ['tabs', { tabId: 7, action: 'close' }],
  ]);
  // The long way still works, and two things in one step are done in the order they are written.
  assert.deepEqual(long({ tool: 'click', args: { target: 'e5' } }, { tool: 'snapshot' }, { click: 'Save', wait: 'Saved', tabId: 3 }), [['click', { target: 'e5' }], ['snapshot', {}], ['click', { target: 'Save', tabId: 3 }], ['wait', { text: 'Saved', tabId: 3 }]]);
  // A step cannot pass for another tool than the one it names, and nothing runs if one step is wrong.
  assert.deepEqual(long({ close: { action: 'open', tabId: 2 } }), [['tabs', { action: 'close', tabId: 2 }]]);
  const wrong = (step, says) => assert.throws(() => longForm([{ snapshot: true }, step]), says);
  wrong({ klick: 'e5' }, /Nothing was run\. Step 2: .*klick.*Steps: open, close/);
  wrong({ click: 'e5', counts: 2 }, /click: there is no counts\. It takes target/);
  wrong({ tool: 'nope' }, /There is no "nope"/);
  wrong({ tool: 'constructor' }, /There is no "constructor"/);
  wrong({ upload: { target: 'e1', paths: ['/etc/hosts'] } }, /upload cannot be used inside a batch/);
  wrong({ tool: 'browsers', args: { select: 'Work' } }, /browsers cannot be used inside a batch/);
  wrong({ click: 'e1', wait: 'x', count: 2 }, /separate steps/);
  wrong({ press: 5 }, /press: keys/);
});

test('what agents have to read stays short', () => {
  // Claude Code cuts a description that is loaded from the start at 4,096 characters, older versions at 2,048.
  assert.ok(TOOLS.batch.description.length < 1500, `batch: ${TOOLS.batch.description.length}`);
  assert.deepEqual(Object.keys(TOOLS).filter(t => TOOLS[t].first), ['batch']);
});

test('the prompt that sets an agent up is the same everywhere', () => {
  const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const [site, page] = ['site/index.html', 'extension/welcome.html'].map(f => /<pre id="prompt">([^<]+)<\/pre>/.exec(read(f))[1]);
  assert.equal(site, page);
  assert.ok(read('README.md').includes(site.replace(/^(?=.)/gm, '   ')));
  // It leaves the steps for each agent to a page of ours, which has to be there.
  const steps = read(`site/${/https:\/\/openbrowsable\.github\.io\/(\S+)/.exec(site)[1]}`);
  for (const agent of ['Claude Code', 'Codex', 'Antigravity', 'opencode', 'Gemini CLI', 'Cursor', 'VS Code', 'Any other agent']) assert.ok(steps.includes(`\n${agent}. `), agent);
  assert.doesNotMatch(steps, / -- /);
  // Nothing goes into the user's own rules without a yes.
  assert.match(steps, /Only after a yes, add this line[^]*use the openbrowsable MCP tools first/);
  // Every entry in it can be pasted as it stands.
  const entries = steps.match(/"openbrowsable": \{.*\}/g).map(e => JSON.parse(`{${e}}`).openbrowsable);
  assert.deepEqual(entries.map(e => [e.command, ...e.args.slice(-3)]), [['npx', '-y', 'openbrowsable@latest', 'mcp'], ['node', '-y', 'openbrowsable@latest', 'mcp'], ['/some/folder/npx', '-y', 'openbrowsable@latest', 'mcp']]);
  // npx looks for node in PATH, so its folder has to be there as well.
  assert.ok(entries[2].env.PATH.startsWith('/some/folder:'));
});

test('the command for Claude Code is the same everywhere and works in PowerShell', () => {
  // PowerShell drops a bare "--", and Claude Code then takes npx's "-y" for its own. npx does
  // not need it: started by an agent there is no terminal, so it asks nothing.
  const files = ['README.md', 'extension/panel.js', 'extension/welcome.html', 'host/cli.mjs', 'site/index.html', 'site/js/page.js', 'site/setup.txt'];
  for (const f of files) {
    const all = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').match(/claude mcp add[^\n'<]*/g);
    assert.deepEqual([...new Set(all)], ['claude mcp add --scope user openbrowsable npx openbrowsable@latest mcp'], f);
  }
});

test('agents are told first when to use this, in a text short enough to reach them whole', async () => {
  const { INSTRUCTIONS } = await import('../host/tools.mjs');
  const [when] = INSTRUCTIONS.split('\n');
  for (const word of ['any work in a browser', 'localhost', 'Prefer it over built-in browsers', 'unless the user or the project']) assert.ok(when.includes(word), word);
  assert.ok(when.length <= 512, `${when.length} characters`);
  // Claude Code before 2.1.296 cuts off what comes after 2,048.
  assert.ok(INSTRUCTIONS.length <= 2048, `${INSTRUCTIONS.length} characters`);
});

test('the pages of the site name the current version of every style and script', async () => {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/stamp.mjs', import.meta.url)), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
