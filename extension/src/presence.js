// What the user sees in a tab an agent holds: a glowing border, a chip that says so,
// and the agent's mouse pointer. All of it is one stylesheet given to Chrome through
// the debugger. Nothing is added to the page's own HTML, the page's security rules do
// not get in the way, and none of it shows up in what the agent reads.
//
// Such a stylesheet stays behind when the debugger lets go. So everything also fades
// out by itself unless it is renewed: if the user presses Cancel on Chrome's bar, or
// the extension stops, it cannot go on claiming that an agent is there. An agent that
// is done rarely says so, and just stops calling. After QUIET it is taken to be done.
// Pauses to think are nearly always shorter, and its next call brings everything back.
//
// Only transforms move, so the graphics chip does the work and the page is never
// painted again for it. Chrome's own highlight overlay cost ten times as much.
import { COLORS, sleep } from './util.js';
import { hooks, send, stateOf } from './cdp.js';

const RENEW = 2500, LIFE = 4000, QUIET = 15_000, TURN = 8000, GLIDE = 160;
// Agents choose their own names, so nothing in one may end the text it is put in.
const chip = s => `"✦  ${s.agent.replace(/["\\]/g, '\\$&')} is working on this with ${chrome.runtime.getManifest().name}"`;
const colorOf = s => `rgb(${COLORS[s.color] ?? COLORS.blue})`;
const css = rules => Object.entries(rules).map(([k, v]) => `${k}: ${v} !important;`).join(' ');

const ON_TOP = { all: 'initial', position: 'fixed', 'z-index': '2147483647', 'pointer-events': 'none', opacity: 'var(--openbrowsable-on)' };
const EDGE = '#000 0 3px, #0007 3px, #0003 14px, #0000 38px calc(100% - 38px), #0003 calc(100% - 14px), #0007 calc(100% - 3px), #000 calc(100% - 3px)';

// The part that stays as it is. The border is a frame with a colour wheel turning
// behind it. That takes two boxes, and <head> is one that every page has to spare.
function still(s) {
  const color = colorOf(s);
  // From the agent's own colour through its neighbours and back.
  const wheel = `conic-gradient(${[0, 45, 90, 45, 0, -35, -70, -35, 0].map(turn => `oklch(from ${color} max(l, .62) max(c, .19) calc(h + ${turn}))`)})`;
  return `@property --openbrowsable-on { syntax: '<number>'; inherits: false; initial-value: 1 }
    @keyframes openbrowsable-turn { to { transform: rotate(1turn) } }
    @keyframes openbrowsable-gone-a { to { --openbrowsable-on: 0 } }
    @keyframes openbrowsable-gone-b { to { --openbrowsable-on: 0 } }
    @media screen {
      head { ${css({ ...ON_TOP, display: 'block', inset: '0', overflow: 'hidden', mask: `linear-gradient(to right, ${EDGE}), linear-gradient(${EDGE})` })} }
      head::before { ${css({ all: 'initial', 'pointer-events': 'none', content: "''", position: 'absolute', left: '50%', top: '50%', width: '150vmax', height: '150vmax', margin: '-75vmax 0 0 -75vmax', background: wheel })} }
      html::after { ${css({
    // The empty text after the slash keeps it out of what agents and screen readers get.
    ...ON_TOP, content: `${chip(s)} / ''`, inset: 'auto 0 22px 0', margin: '0 auto', width: 'max-content',
    'box-sizing': 'border-box', 'max-width': 'calc(100vw - 24px)', overflow: 'hidden', 'text-overflow': 'ellipsis',
    padding: '8px 16px', border: '1.5px solid transparent', 'border-radius': '99px', color: '#fff', 'white-space': 'pre',
    font: '500 13px/18px system-ui, sans-serif', 'box-shadow': '0 6px 24px #0005',
    background: `linear-gradient(#15161c, #15161c) padding-box, ${wheel} border-box`,
  })} }
    }`;
}

// Two sides of an empty box, slanted into the usual arrow. A picture could be
// blocked by the page's security rules.
const arrow = (x, y, size) => `translate(${x}px, ${y}px) matrix(1, 1, 0, 1, 0, 0) scale(${size})`;
const pointer = (s, p) => `html::before { ${css({
  ...ON_TOP, content: "''", left: '0', top: '0', 'border-style': 'solid', 'border-width': '12px 11.1px 13.5px 6.9px',
  'border-color': `${colorOf(s)} transparent transparent ${colorOf(s)}`, filter: 'drop-shadow(0 0 .7px #fff) drop-shadow(0 0 .7px #fff) drop-shadow(0 1px 2px #0006)',
  'transform-origin': '0 0', transform: arrow(p.x, p.y, p.down ? 0.77 : 1), transition: `transform ${GLIDE}ms cubic-bezier(.2, .8, .3, 1)`,
})} }
  ${p.first ? `@starting-style { html::before { transform: translate(50vw, 50vh) matrix(1, 1, 0, 1, 0, 0) scale(1) !important } }` : ''}`;

// The part that changes. Another name for the fade starts its countdown again. The
// wheel is only ever given a few turns ahead, so it does not go on unseen after one.
function moving(s, b) {
  b.flip = !b.flip;
  return `@media screen {
    ${b.pointer ? pointer(s, b.pointer) : ''}
    head, html::before, html::after { animation: openbrowsable-gone-${b.flip ? 'a' : 'b'} .8s ${LIFE}ms forwards !important; }
    head::before { animation: openbrowsable-turn ${TURN}ms linear ${Math.ceil((Date.now() - b.began) / TURN) + 2} !important; }
    head, head::before, html::before, html::after { visibility: ${b.hidden ? 'hidden' : 'visible'} !important; }
  }
  @media (prefers-reduced-motion: reduce) { head::before { animation-play-state: paused !important } html::before { transition: none !important } }`;
}

// Is the user looking at this tab?
async function watched(s) {
  const tab = await chrome.tabs.get(s.tabId).catch(() => null);
  return Boolean(tab?.active) && (await chrome.windows.get(tab.windowId)).state !== 'minimized';
}

const working = b => b.calls > 0 || Date.now() < b.until;
const write = (s, styleSheetId, text) => send(s, 'CSS.setStyleSheetText', { styleSheetId, text });

async function apply(s, b) {
  if (s.dialog || s.show !== b) return;
  const here = b.page === s.navs;
  if (b.over) {
    if (here) await Promise.all([write(s, b.moving, ''), write(s, b.still, '')]);
    return;
  }
  if (!working(b)) return; // fades by itself
  if (!s.attached || !(here && b.hidden) && !(await watched(s))) return;
  if (!here) {
    const page = s.navs;
    if (!b.on) { await send(s, 'CSS.enable'); b.on = true; }
    const [one, two] = [0, 1].map(() => send(s, 'CSS.createStyleSheet', { frameId: s.mainFrame, force: true }));
    Object.assign(b, { still: (await one).styleSheetId, moving: (await two).styleSheetId, page, began: Date.now() });
    await write(s, b.still, still(s));
  }
  await write(s, b.moving, moving(s, b));
}

// Changes made while one is being written go out together in the next. This is only
// for show, so it never fails an action or holds one up for long.
function update(s) {
  const b = s.show;
  if (!b) return null;
  b.again = true;
  b.work ??= (async () => { while (b.again) { b.again = false; await apply(s, b); } })().catch(() => {}).finally(() => { b.work = null; });
  return Promise.race([b.work, sleep(300)]);
}

// A call is using this tab. Returns what to do when that call is over.
export function hold(s) {
  const b = s.show ??= { page: null, calls: 0, until: 0, timer: setInterval(() => update(s), RENEW) };
  b.calls++;
  update(s);
  return () => { b.calls--; b.until = Date.now() + QUIET; };
}

// Moves the pointer there, and waits until it has arrived if the user can see it.
export async function pointAt(s, { x, y }) {
  const b = s.show;
  if (!b) return;
  const far = !b.pointer || Math.hypot(b.pointer.x - x, b.pointer.y - y) > 2;
  b.pointer = { x, y, first: !b.pointer };
  await update(s);
  if (far && b.page === s.navs && await watched(s).catch(() => false)) await sleep(GLIDE);
}

export function pressPointer(s) {
  const p = s.show?.pointer;
  if (!p) return;
  p.down = true;
  update(s);
  setTimeout(() => { p.down = false; update(s); }, 150);
}

// Out of the way for a picture meant for the agent, and back again.
export async function conceal(s, hidden = true) {
  if (!s.show) return;
  s.show.hidden = hidden;
  await update(s);
}

function stop(s) {
  clearInterval(s.show?.timer);
  s.show = null;
}
hooks.newPage = s => { update(s); };
hooks.lost = stop;
hooks.leaving = async s => {
  if (!s.show) return;
  s.show.over = true;
  await update(s);
  stop(s);
};

// The user turns to a tab that an agent already holds.
chrome.tabs.onActivated.addListener(({ tabId }) => { const s = stateOf(tabId); if (s) update(s); });

// The same pointer for recordings, which are made from screenshots.
export function paintPointer(g, s, x, y) {
  g.beginPath();
  for (const [dx, dy] of [[0, 0], [0, 25.5], [6.9, 18.9], [18, 18]]) g.lineTo(x + dx, y + dy);
  g.closePath();
  g.fillStyle = colorOf(s);
  g.strokeStyle = '#fff';
  g.lineWidth = 1.5;
  g.fill();
  g.stroke();
}
