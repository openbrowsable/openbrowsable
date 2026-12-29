// The room and the things in it, and seek(seconds), which shows any moment of the film. The story is
// in scenes.js. Nothing runs by the clock, so a frame always comes out the same.
import { W, H, seg, mix, EASE, hex } from './tools.js';
import { plan, LINES } from './plan.js';
import { story } from './scenes.js';

export const lines = await (await fetch('/voice.json')).json(), T = plan(lines), FAR = 2300;
const html = s => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
const icon = d => `<svg class="ic" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const BACK = icon('M20 12H5M11 5l-7 7 7 7'), ON = icon('M4 12h15M13 5l7 7-7 7'), AGAIN = icon('M20 11a8 8 0 1 0-2 6M20 4v7h-7'), PLUS = icon('M12 6v12M6 12h12'), X = icon('M7 7l10 10M17 7 7 17'), TUNE = icon('M4 8h9M19 8h1M4 16h1M11 16h9M16 5.500v5M8 13.500v5');
const AGENTS = { 'Claude Code': 'var(--claude)', Antigravity: 'var(--anti)', opencode: 'var(--open)' };
let logos = 0;
export const LOGO = (size, id = `logo${logos++}`) => `<svg class="logo" width="${size}" height="${size}" viewBox="0 0 128 128"><clipPath id="${id}"><rect width="128" height="128" rx="28"/></clipPath><g clip-path="url(#${id})"><rect width="128" height="128" fill="#aeb4ff"/><path d="M0 0H128V40H84Q72 40 72 28V26Q72 16 62 16H26Q16 16 16 26V28Q16 40 4 40H0Z" fill="#17171a"/><g class="eyes"><rect x="46" y="62" width="16" height="38" rx="8" fill="#17171a"/><rect x="78" y="62" width="16" height="38" rx="8" fill="#17171a"/></g></g></svg>`;
export const TICK = '<svg class="tick" viewBox="0 0 24 24"><path d="M7 12.600l3.400 3.400L17 9"/></svg>';

const stage = document.getElementById('stage'); Object.assign(stage.style, { width: `${W}px`, height: `${H}px` });
const airs = ['#b9beff', '#d5c9ff', '#c4e0ff'].map(c => { const a = html(`<div class="air" style="background:radial-gradient(closest-side, ${c}, ${c}00)"></div>`); stage.append(a); return a; });
const world = html('<div class="world"></div>'); stage.append(world);
const LENS = new DOMMatrix().translate(W / 2, H / 2).multiply(new DOMMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1 / FAR, 0, 0, 0, 1])).translate(-W / 2, -H / 2);
world.style.perspective = `${FAR}px`;
const nodes = [];

// Something in the room. x, y: where its point (ax, ay; the middle if not said) is. z: nearer or farther. rx, ry, rz: how it is turned.
export class Node {
  constructor(s, z = 0) { this.el = typeof s === 'string' ? html(s) : s; this.el.classList.add('node'); this.el.style.zIndex = z; this.el.style.visibility = 'hidden'; world.append(this.el); nodes.push(this); this.pose = null; }
  full(p) { return { x: W / 2, y: H / 2, z: 0, ax: this.el.offsetWidth / 2, ay: this.el.offsetHeight / 2, s: 1, rx: 0, ry: 0, rz: 0, o: 1, blur: 0, ...p }; }
  set(p) {
    p = this.pose = this.full(p); this.shown = p.o > .004 && p.s > .001;
    this.at = new DOMMatrix().translate(p.x, p.y, p.z).rotateAxisAngle(1, 0, 0, p.rx).rotateAxisAngle(0, 1, 0, p.ry).rotateAxisAngle(0, 0, 1, p.rz).scale(p.s).translate(-p.ax, -p.ay);
    const e = this.el.style; e.visibility = this.shown ? 'visible' : 'hidden'; if (!this.shown) return this;
    e.transform = this.at.toString(); e.opacity = p.o; e.filter = p.blur > .15 ? `blur(${p.blur.toFixed(2)}px)` : ''; return this;
  }
  // [[second, pose], [second, pose, seconds it takes, ease], ...]
  go(t, keys, float = 1) {
    let p = this.full(keys[0][1]), was = keys[0][1];
    for (const [from, to, long = .9, ease = 'out'] of keys.slice(1)) { was = { ...was, ...to }; const k = EASE[ease](seg(t, from, from + long)); if (k !== 0) { const q = this.full(was); for (const n in q) p[n] = mix(p[n], q[n], n === 'o' ? Math.min(1, Math.max(0, k)) : k); } }
    const n = nodes.indexOf(this); p.ry += Math.sin(t * .8 + n) * 1.3 * float; p.rx += Math.cos(t * .66 + n * 2) * 1 * float; p.y += Math.sin(t * .95 + n * 3) * 5 * float; p.o = Math.max(0, p.o); return this.set(p);
  }
  // Where a point of it is seen.
  see(x, y) { const p = LENS.multiply(this.at).transformPoint(new DOMPoint(x, y)); return [p.x / p.w, p.y / p.w]; }
}

// A page in a frame of its own.
export class Page extends Node {
  constructor(s, z) { super(s, z); this.frame = this.el.querySelector('iframe'); }
  get doc() { return this.frame.contentDocument; }
  $(q) { return typeof q === 'string' ? this.doc.querySelector(q) : q; }
  spot(q, dx = 0, dy = 0) { const r = this.$(q).getBoundingClientRect(); let x = 0, y = 0, e = this.frame; while (e !== this.el) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return { ax: x + r.left + r.width / 2 + dx, ay: y + r.top + r.height / 2 + dy, w: r.width, h: r.height }; }
  on(q, dx = 0, dy = 0) { const p = this.spot(q, dx, dy); return this.see(p.ax, p.ay); }
  // the agent's own pointer, which the extension draws: [[second it arrives, where, seconds it takes]]
  point(t, stops, presses = []) {
    const at = el => { if (Array.isArray(el)) return el; const r = this.$(el).getBoundingClientRect(); return [r.left + r.width * .56, r.top + r.height * .55]; };
    let [x, y] = at(stops[0][1]);
    for (const [when, el, long = .7] of stops.slice(1)) { const k = EASE.both(seg(t, when - long, when)), [u, v] = at(el); x = mix(x, u, k); y = mix(y, v, k); }
    const root = this.doc.documentElement.style; root.setProperty('--px', `${x}px`); root.setProperty('--py', `${y}px`); root.setProperty('--ps', presses.some(p => t >= p && t < p + .16) ? .77 : 1);
  }
}

const frame = (src, agent, more = '') => `<iframe src="${src}" ${agent ? `data-agent="${agent}"` : ''} ${more}></iframe>`;
export function windowOf({ agent, tabs, url, src, width = 1040, height = 500, small, far = '270deg' }, z) {
  const tab = ([name, letter, color], i) => `<span class="tab ${i === 0 ? 'top' : ''}">${letter ? `<i class="mark" style="background:${color}">${letter}</i>` : LOGO(19)}${name}${i === 0 ? X : ''}</span>`;
  return new Page(`<div class="win lit" style="--far:${far};--ww:${width}px;--vh:${height}px"><div class="clip"><div class="strip">${small ? '' : '<span class="lights"><i></i><i></i><i></i></span>'}<span class="grp ${agent ? '' : 'bare'}" ${agent ? `style="--c:${AGENTS[agent]}"` : ''}>${agent ? `<b>${agent}</b>` : ''}${tab(tabs[0], 0)}</span>${tabs.slice(1).map((x, i) => tab(x, i + 1)).join('')}${small ? '' : PLUS}</div>
    ${small ? '' : `<div class="bar">${BACK}${ON}${AGAIN}<span class="url">${TUNE}<span>${url}</span></span>${LOGO(24)}<i class="me">S</i></div>`}<div class="view">${frame(src, agent)}</div></div><div class="far"></div></div>`, z);
}
export const panelOf = (state, z) => new Page(`<div class="panel lit"><div class="view">${frame(`/${state}/panel.html?window`, null, 'data-fit')}</div></div>`, z);
export const formOf = (src, height, z) => new Page(`<div class="form lit"><div class="view" style="height:${height}px">${frame(src, null, 'data-bare')}</div></div>`, z);

// Words that come letter by letter, out of focus at first. Each starts with the voice, at the seconds in `when`.
export class Line extends Node {
  constructor(text, { size = 100, from = '#3f46cf', to = '#a0a7ff', ink = [], weight = 500, align = 'center' } = {}, z = 50) {
    super(`<div class="line" style="font-size:${size}px;font-weight:${weight};text-align:${align}">${text.split('\n').map(l => `<div>${l.split(' ').map(w => `<b>${[...w].map(c => `<s>${c}</s>`).join('')}</b>`).join('<b> </b>')}</div>`).join('')}</div>`, z);
    this.words = [...this.el.querySelectorAll('b')].filter(b => b.textContent.trim()); const all = this.words.flatMap(b => [...b.children]);
    this.words.forEach((b, i) => { const dark = ink.includes(i); [...b.children].forEach(s => { s.style.color = dark ? 'var(--ink)' : hex(from, to, all.indexOf(s) / Math.max(1, all.length - 1)); }); });
  }
  play(t, pose, when, out = 1e9) {
    if (t < (Array.isArray(when) ? when[0] : when) - .05 || t > out + .45) { this.set({ ...pose, o: 0 }); return this; }
    this.words.forEach((b, i) => { const start = Array.isArray(when) ? when[Math.min(i, when.length - 1)] : when + i * .07; [...b.children].forEach((s, j) => { const k = EASE.out(seg(t, start + j * .018, start + j * .018 + .62)); s.style.opacity = Math.min(1, k * 1.25); s.style.filter = k < .985 ? `blur(${((1 - k) * 16).toFixed(1)}px)` : ''; s.style.transform = `translateY(${((1 - k) * .28).toFixed(3)}em)`; }); });
    const g = EASE.in(seg(t, out, out + .4)); return this.go(t, [[0, { ...pose, y: pose.y - g * 46, blur: g * 18, o: 1 - g, s: (pose.s ?? 1) * (1 + .02 * seg(t, Array.isArray(when) ? when[0] : when, (Array.isArray(when) ? when[0] : when) + 4)) }]], .25);
  }
}

// A box that turns from one thing into the next: its size, corners and colour move, and what is in it changes over.
export class Box extends Node {
  constructor(inside, z) { super(`<div><div class="lit"><div class="box">${inside.map(s => `<div>${s}</div>`).join('')}</div></div></div>`, z); this.lit = this.el.firstChild; this.box = this.lit.firstChild; this.parts = [...this.box.children]; }
  // [[second, { w, h, r, fill, part }, seconds it takes, ease], ...]
  shape(t, keys) {
    let p = { ...keys[0][1] }, was = p; let part = p.part, since = -9;
    for (const [from, to, long = .55, ease = 'spring'] of keys.slice(1)) { const k = EASE[ease](seg(t, from, from + long)), next = { ...was, ...to }; if (t >= from) { for (const n of ['w', 'h', 'r']) p[n] = mix(p[n], next[n], k); p.fill = k >= 1 || p.fill === next.fill ? next.fill : hex(p.fill.startsWith('#') ? p.fill : next.fill, next.fill, Math.min(1, Math.max(0, k))); if (next.part !== part) { part = next.part; since = from; } } was = next; }
    Object.assign(this.box.style, { width: `${p.w}px`, height: `${p.h}px`, background: p.fill }); this.lit.style.setProperty('--r', `${Math.min(p.r, p.w / 2, p.h / 2)}px`);
    this.parts.forEach((e, i) => { const k = EASE.soft(seg(t, since + .1, since + .42)), on = i === part; e.style.opacity = on ? k : 0; e.style.filter = on && k < 1 ? `blur(${(1 - k) * 12}px)` : ''; e.style.visibility = on ? 'inherit' : 'hidden'; });
    return this;
  }
}

// The user's own pointer: [[second it arrives, () => [x, y], seconds it takes]]
export class Hand {
  constructor() { this.ring = new Node('<div class="ring" style="width:150px;height:150px"></div>', 90); this.arrow = new Node('<div class="hand"><svg viewBox="-1.500 -1.500 23 31"><path d="M1 1v24.500l6.300-5.700 4.100 8.500 3.900-1.900-4-8.200h8.400z" fill="#17182c" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg></div>', 91); }
  move(t, from, to, stops, presses = []) {
    if (t < from - .4 || t > to + .4) { this.ring.set({ o: 0 }); this.arrow.set({ o: 0 }); return; }
    let [x, y] = stops[0][1]();
    for (const [when, at, long = .75] of stops.slice(1)) { if (t < when - long) continue; const k = EASE.both(seg(t, when - long, when)), [u, v] = at(); const bend = Math.sin(k * Math.PI) * 26; x = mix(x, u, k); y = mix(y, v, k) - bend; }
    const o = seg(t, from - .3, from) * (1 - seg(t, to, to + .3)), last = presses.filter(p => t >= p).pop() ?? -9, k = seg(t, last, last + .5), near = presses.find(p => t >= p - .08 && t < p + .1);
    this.arrow.set({ ax: 4, ay: 4, x, y, o, s: near ? .84 : 1 }); this.ring.set({ x, y, s: .25 + EASE.soft(k) * .95, o: k < 1 && last > 0 ? (1 - k) * o : 0 });
  }
}

const draw = story({ T, LINES, lines, html });
await Promise.all([...[...document.querySelectorAll('iframe')].map(f => new Promise(r => { if (f.contentDocument?.readyState === 'complete' && f.contentWindow.location.href !== 'about:blank') r(); else f.onload = r; })), ...[400, 500, 600, 700].map(w => document.fonts.load(`${w} 60px "Hanken Grotesk"`))]);
const presence = await (await fetch('/presence.json')).json();
await new Promise(r => setTimeout(r, 1200)); // the question's buttons wake up after .7 s, so that no stray key answers it
for (const f of document.querySelectorAll('iframe')) {
  const d = f.contentDocument, css = d.createElement('style'), agent = f.dataset.agent;
  css.textContent = `${agent ? presence[agent] : ''} @media (min-width: 521px) { main:has(.promo) { margin-left: 0 !important; padding-left: 30px !important } } ${'bare' in f.dataset ? 'header { display: none !important } body { background: #fff !important } form { width: auto !important; margin: 0 !important; border: 0 !important; padding: 30px 32px !important }' : ''}`;
  d.documentElement.append(css);
  if ('fit' in f.dataset) f.parentNode.style.height = `${Math.ceil(d.querySelector('.ask').getBoundingClientRect().bottom + 18)}px`;
}

function place(t) {
  for (const n of nodes) if (n.shown !== false) { n.shown = false; n.el.style.visibility = 'hidden'; }
  airs.forEach((a, i) => { a.style.transform = `translate(${W * [.12, .92, .55][i] + Math.sin(t * .21 + i * 2) * 150}px, ${H * [.05, .85, 1.25][i] + Math.cos(t * .17 + i) * 110}px)`; a.style.opacity = [.36, .34, .4][i]; });
  draw(t);
  for (const n of nodes) if (n.shown && n.frame?.dataset.agent) n.doc.documentElement.style.setProperty('--turn', `${t * 45}deg`);
}
const corners = () => nodes.filter(n => n.shown).map(n => [n, [[0, 0], [n.el.offsetWidth, 0], [0, n.el.offsetHeight], [n.el.offsetWidth, n.el.offsetHeight]].flatMap(c => n.see(...c)), n.pose.o]);
window.seek = t => { place(t); return new Promise(r => requestAnimationFrame(() => r(1))); };
// How far anything moves in half a frame, in pixels: a fast one is taken several times, and blurs.
window.pace = (t, step) => { place(t); const a = corners(); place(t + step); const b = new Map(corners().map(x => [x[0], x])); let far = 0; for (const [n, c, o] of a) { const m = b.get(n); if (m && o > .05) c.forEach((v, i) => { far = Math.max(far, Math.min(400, Math.abs(v - m[1][i]))); }); } return far; };
await window.seek(0);
window.ready = true;
