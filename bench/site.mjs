// Ten everyday jobs. The server keeps what really happened for each run, and that
// decides whether a job was done, not what the agent says about it.
import { createServer } from 'node:http';

const runs = new Map();
const stateOf = id => runs.get(id) ?? runs.set(id, { events: [] }).get(id);

const css = `body{font:15px system-ui;margin:0;color:#222}header,footer{background:#eef;padding:12px 24px}nav a{margin-right:14px}main{padding:24px;max-width:980px}label{display:block;margin:10px 0}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:5px 9px}button{padding:6px 12px}.card{border:1px solid #ccc;padding:10px;margin:8px 0;border-radius:6px}`;
const links = ['Home', 'Products', 'Orders', 'Customers', 'Reports', 'Billing', 'Team', 'Settings', 'Help', 'Status'];
const page = (title, body, script = '') => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title><style>${css}</style>
<header><b>Northwind Office</b> <nav>${links.map(l => `<a href="#${l}">${l}</a>`).join('')}</nav></header><main><h1>${title}</h1>${body}</main>
<footer>${links.map(l => `<a href="#f-${l}">${l} info</a> `).join('')}<p>Northwind Office, demo data only.</p></footer>
<script>const send = (kind, data) => fetch('event', {method:'POST', body: JSON.stringify({kind, data})});${script}</script></html>`;

// Repeatable made-up rows.
const rows = Array.from({ length: 140 }, (_, i) => ({ sku: `NW-${1000 + i * 7}`, name: `${['Oak', 'Steel', 'Linen', 'Glass', 'Cork'][i % 5]} ${['Lamp', 'Desk', 'Chair', 'Shelf', 'Tray', 'Clock', 'Frame'][i % 7]}`, stock: (i * 37) % 91, price: 10 + ((i * 13) % 80) }));
const shop = ['Blue Mug', 'Red Mug', 'Green Mug', 'Tea Pot', 'Coffee Press', 'Blue Plate', 'Red Plate', 'Bread Knife', 'Oak Board', 'Blue Bowl', 'Salt Mill', 'Pepper Mill'];
const last = (s, kind) => s.events.filter(e => e.kind === kind).at(-1)?.data;
const said = (answer, ...parts) => parts.every(p => answer.toLowerCase().includes(p.toLowerCase()));

export const TASKS = {
  form: {
    ask: 'Register this supplier and submit the form: company "Birch & Co", contact email orders@birch.example, country Norway, category Wholesale, start date 2027-03-15, payment by bank transfer, wants the newsletter, notes "Deliver to dock 4".',
    page: () => page('New supplier', `<form id="f"><label>Company <input name="company"></label><label>Contact email <input type="email" name="email"></label>
      <label>Country <select name="country"><option value="">Choose</option>${['Denmark', 'Finland', 'Iceland', 'Norway', 'Sweden'].map(c => `<option>${c}</option>`).join('')}</select></label>
      <fieldset><legend>Category</legend>${['Retail', 'Wholesale', 'Services'].map(c => `<label><input type="radio" name="category" value="${c}"> ${c}</label>`).join('')}</fieldset>
      <label>Start date <input type="date" name="start"></label><fieldset><legend>Payment</legend>${['Card', 'Bank transfer', 'Invoice'].map(c => `<label><input type="radio" name="pay" value="${c}"> ${c}</label>`).join('')}</fieldset>
      <label><input type="checkbox" name="news" value="yes"> Send me the newsletter</label><label>Notes <textarea name="notes"></textarea></label><button>Register</button></form><p id="m"></p>`,
    `f.onsubmit = e => { e.preventDefault(); send('form', Object.fromEntries(new FormData(f))); m.textContent = 'Supplier registered.'; }`),
    done: s => { const d = last(s, 'form'); return d && d.company === 'Birch & Co' && d.email === 'orders@birch.example' && d.country === 'Norway' && d.category === 'Wholesale' && d.start === '2027-03-15' && d.pay === 'Bank transfer' && d.news === 'yes' && d.notes.trim() === 'Deliver to dock 4'; },
  },
  lookup: {
    ask: `Find the item with SKU ${rows[103].sku} in the stock list. Reply with its stock and price.`,
    page: () => page('Stock list', `<table><tr><th>SKU</th><th>Name</th><th>Stock</th><th>Price</th></tr>${rows.map(r => `<tr><td>${r.sku}</td><td>${r.name}</td><td>${r.stock}</td><td>$${r.price}</td></tr>`).join('')}</table>`),
    done: (s, a) => said(a, String(rows[103].stock), String(rows[103].price)),
  },
  shop: {
    ask: 'Order 3 Blue Mugs and 1 Bread Knife. Ship to Kai Berg, 12 Harbour Road. Place the order.',
    page: () => page('Shop', `<div id="v"></div>`, `const items = ${JSON.stringify(shop)}; const cart = {}; let q = '';
      const list = () => { v.innerHTML = '<label>Search <input id="q"></label><p id="n"></p><div id="l"></div><button id="go">View cart</button>'; const sq = document.getElementById('q'); sq.value = q; const show = () => { l.innerHTML = items.filter(i => i.toLowerCase().includes(q.toLowerCase())).map(i => '<div class="card"><b>' + i + '</b> <button data-i="' + i + '" aria-label="Add ' + i + ' to cart">Add to cart</button></div>').join(''); n.textContent = Object.values(cart).reduce((a, b) => a + b, 0) + ' in cart'; }; sq.oninput = () => { q = sq.value; show(); }; l.onclick = e => { const i = e.target.dataset.i; if (i) { cart[i] = (cart[i] || 0) + 1; show(); } }; go.onclick = basket; show(); };
      const basket = () => { v.innerHTML = '<h2>Cart</h2>' + Object.keys(cart).map(i => '<label>' + i + ' quantity <input type="number" min="0" data-q="' + i + '" value="' + cart[i] + '"></label>').join('') + '<button id="back">Keep shopping</button> <button id="co">Checkout</button>'; v.oninput = e => { if (e.target.dataset.q) cart[e.target.dataset.q] = +e.target.value; }; back.onclick = list; co.onclick = pay; };
      const pay = () => { v.innerHTML = '<h2>Checkout</h2><label>Full name <input id="fn"></label><label>Address <input id="ad"></label><button id="po">Place order</button>'; po.onclick = () => { send('order', { cart, name: fn.value, address: ad.value }); v.innerHTML = '<h2>Thank you, order placed.</h2>'; }; }; list();`),
    done: s => { const d = last(s, 'order'); if (!d) return false; const c = Object.entries(d.cart).filter(([, n]) => n > 0); return c.length === 2 && d.cart['Blue Mug'] === 3 && d.cart['Bread Knife'] === 1 && d.name.trim() === 'Kai Berg' && d.address.trim() === '12 Harbour Road'; },
  },
  frame: {
    ask: 'Book the 14:30 slot for "Mira Holt" using the booking widget on this page.',
    page: ({ other, id }) => page('Contact us', `<p>Pick a time that suits you.</p><iframe title="Booking" src="${other}/r/${id}/widget" width="520" height="320"></iframe>`),
    done: s => { const d = last(s, 'booking'); return d?.time === '14:30' && d.name.trim() === 'Mira Holt'; },
  },
  chart: {
    ask: 'Look at the sales chart. Reply with the month that had the highest sales and the month that had the lowest.',
    page: () => page('Sales', '<canvas id="c" width="760" height="340"></canvas>', `const g = c.getContext('2d'); const d = [42,55,38,61,47,70,66,29,58,83,52,64]; 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').forEach((m, i) => { g.fillStyle = '#47b'; g.fillRect(20 + i * 61, 300 - d[i] * 3, 42, d[i] * 3); g.fillStyle = '#222'; g.font = '14px sans-serif'; g.fillText(m, 27 + i * 61, 322); });`),
    done: (s, a) => /\boct/i.test(a) && /\baug/i.test(a),
  },
  custom: {
    ask: 'Set the priority of ticket #4 to "Urgent" and assign it to Priya, then save.',
    page: () => page('Tickets', `${[1, 2, 3, 4, 5, 6].map(n => `<div class="card"><b>#${n}</b> ${['Printer jam', 'VPN down', 'New laptop', 'Badge lost', 'Wifi slow', 'Email bounce'][n - 1]} <span class="dd" data-n="${n}" data-k="priority">Priority: Normal</span> <span class="dd" data-n="${n}" data-k="owner">Owner: nobody</span> <span class="sv" data-n="${n}">Save</span></div>`).join('')}<style>.dd,.sv{display:inline-block;border:1px solid #888;border-radius:4px;padding:4px 10px;margin:0 4px;cursor:pointer;position:relative}.menu{position:absolute;left:0;top:30px;background:#fff;border:1px solid #888;z-index:5}.menu div{padding:6px 16px}</style>`,
    `const opts = { priority: ['Low','Normal','High','Urgent'], owner: ['Sam','Priya','Lee','Noor'] }; const st = {}; const closeAll = () => document.querySelectorAll('.menu').forEach(x => x.remove());
      document.querySelectorAll('.dd').forEach(d => { d.onclick = e => { e.stopPropagation(); const had = d.querySelector('.menu'); closeAll(); if (had) return; const u = document.createElement('div'); u.className = 'menu'; for (const o of opts[d.dataset.k]) { const x = document.createElement('div'); x.textContent = o; x.onclick = ev => { ev.stopPropagation(); (st[d.dataset.n] ??= {})[d.dataset.k] = o; closeAll(); d.textContent = (d.dataset.k === 'owner' ? 'Owner: ' : 'Priority: ') + o; }; u.append(x); } d.append(u); }; });
      document.querySelectorAll('.sv').forEach(b => { b.onclick = () => { send('ticket', { n: b.dataset.n, ...st[b.dataset.n] }); b.textContent = 'Saved'; }; });`),
    done: s => { const t = s.events.filter(e => e.kind === 'ticket'); return t.length > 0 && t.every(e => e.data.n === '4') && t.at(-1).data.priority === 'Urgent' && t.at(-1).data.owner === 'Priya'; },
  },
  debug: {
    ask: 'The "Load report" button on this page does not work. Try it, then find out why using the browser\'s console and network information. Reply with the HTTP status code and the exact error code from the response body.',
    page: () => page('Reports', '<button id="b">Load report</button><p id="o"></p>', `b.onclick = async () => { o.textContent = 'Loading...'; const r = await fetch('report'); if (!r.ok) { console.error('Report failed with status ' + r.status); o.textContent = 'Something went wrong.'; } };`),
    done: (s, a) => said(a, '503', 'QUOTA_LEDGER_LOCKED'),
  },
  banner: {
    ask: 'Decline optional cookies, then subscribe kim@example.com to the weekly digest.',
    page: () => page('Newsletter', `<label>Email <input id="e"></label><label>Frequency <select id="q"><option>Daily</option><option>Weekly</option><option>Monthly</option></select></label><button id="s">Subscribe</button><p id="m"></p>
      <div id="ck" style="position:fixed;inset:0;background:#0009;display:grid;place-items:center"><div style="background:#fff;padding:24px"><p>We use cookies.</p><button id="ya">Accept all</button> <button id="no">Only necessary</button></div></div>`,
    `ya.onclick = () => { send('cookies', 'all'); ck.remove(); }; no.onclick = () => { send('cookies', 'necessary'); ck.remove(); }; s.onclick = () => { send('digest', { email: e.value, how: q.value }); m.textContent = 'Subscribed.'; };`),
    done: s => last(s, 'cookies') === 'necessary' && last(s, 'digest')?.email === 'kim@example.com' && last(s, 'digest')?.how === 'Weekly',
  },
  board: {
    ask: 'On the task board, move the card "Order badges" from To do to Done by dragging it.',
    page: () => page('Task board', `<div style="display:flex;gap:16px">${['To do', 'Doing', 'Done'].map((c, i) => `<section class="col" data-c="${c}" style="width:240px;min-height:320px;background:#f4f4f4;padding:10px"><h2>${c}</h2>${[['Call venue', 'Order badges', 'Print signs'], ['Book hotel'], ['Send invites']][i].map(t => `<div class="card" draggable="true">${t}</div>`).join('')}</section>`).join('')}</div>`,
    `let held; document.querySelectorAll('.card').forEach(c => { c.ondragstart = e => { held = c; e.dataTransfer.setData('text/plain', c.textContent); }; }); document.querySelectorAll('.col').forEach(c => { c.ondragover = e => e.preventDefault(); c.ondrop = e => { e.preventDefault(); if (!held) return; c.append(held); send('move', { card: held.textContent, to: c.dataset.c, real: e.isTrusted }); held = null; }; });`),
    done: s => { const m = s.events.filter(e => e.kind === 'move'); const at = {}; for (const e of m) at[e.data.card] = e.data.to; return at['Order badges'] === 'Done' && Object.keys(at).length === 1; },
  },
  confirm: {
    ask: 'Delete the customer "Test Account 2" from the list, and confirm the deletion.',
    page: () => page('Customers', `<div id="l"></div>`, `let c = ['Aster Ltd','Test Account 1','Test Account 2','Birch & Co']; const draw = () => { l.innerHTML = c.map(n => '<div class="card">' + n.replace('&', '&amp;') + ' <button data-n="' + n.replace('&', '&amp;') + '" aria-label="Delete ' + n.replace('&', '&amp;') + '">Delete</button></div>').join(''); }; l.onclick = e => { const n = e.target.dataset.n; if (n && confirm('Delete ' + n + '? This cannot be undone.')) { c = c.filter(x => x !== n); send('delete', n); draw(); } }; draw();`),
    done: s => { const d = s.events.filter(e => e.kind === 'delete'); return d.length === 1 && d[0].data === 'Test Account 2'; },
  },
};

const widget = `<!doctype html><title>Booking</title><style>${css}</style><main><div id="t">${['09:00', '10:30', '13:00', '14:30', '16:00'].map(t => `<button data-t="${t}">${t}</button> `).join('')}</div><label>Your name <input id="n"></label><button id="b">Book</button><p id="m">No time chosen.</p></main>
<script>let time; t.onclick = e => { if (e.target.dataset.t) { time = e.target.dataset.t; m.textContent = 'Chosen: ' + time; } }; b.onclick = () => { fetch('event', {method:'POST', body: JSON.stringify({kind:'booking', data:{time, name: n.value}})}); m.textContent = 'Booked.'; };</script>`;

export function startSite() {
  const server = createServer((req, res) => {
    const [, , id, what] = req.url.split('?')[0].split('/');
    const reply = (body, type = 'text/html; charset=utf-8', status = 200) => { res.writeHead(status, { 'content-type': type }); res.end(body); };
    if (!req.url.startsWith('/r/') || !runs.has(id)) return reply('Not found', 'text/plain', 404);
    if (what === 'event') {
      let body = '';
      req.on('data', d => { body += d; });
      req.on('end', () => { stateOf(id).events.push(JSON.parse(body)); reply('{}', 'application/json'); });
      return;
    }
    if (what === 'report') return reply('{"error":{"code":"QUOTA_LEDGER_LOCKED","message":"Try again later"}}', 'application/json', 503);
    if (what === 'widget') return reply(widget);
    if (TASKS[what]) return reply(TASKS[what].page({ id, other: `http://127.0.0.1:${server.address().port}` }));
    reply('Not found', 'text/plain', 404);
  });
  return new Promise(ready => server.listen(0, () => ready({
    port: server.address().port,
    begin(id) { stateOf(id); },
    check: (id, task, answer) => Boolean(TASKS[task].done(stateOf(id), answer)),
    events: id => stateOf(id).events,
    close: () => server.close(),
  })));
}
