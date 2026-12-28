// Puts the photos together. Drawn here are the headlines, the windows around the photos, the
// agent's terminal, and the user's own black pointer.
const INK = '#17171a', BRAND = '#aeb4ff';
const AGENTS = { 'Claude Code': '#1a73e8', Antigravity: '#188038', opencode: '#9334e6' };

const logo = size => `<svg width="${size}" height="${size}" viewBox="0 0 128 128" style="border-radius:22%;display:block"><rect width="128" height="128" fill="${BRAND}"/><path d="M0 0H128V40H84Q72 40 72 28V26Q72 16 62 16H26Q16 16 16 26V28Q16 40 4 40H0Z" fill="${INK}"/><rect x="42" y="60" width="18" height="42" rx="9" fill="${INK}"/><rect x="76" y="60" width="18" height="42" rx="9" fill="${INK}"/></svg>`;
const icon = d => `<svg class="ic" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const BACK = icon('M20 12H5M11 5l-7 7 7 7'), ON = icon('M4 12h15M13 5l7 7-7 7'), AGAIN = icon('M20 11a8 8 0 1 0-2 6M20 4v7h-7'), PLUS = icon('M12 6v12M6 12h12'), X = icon('M7 7l10 10M17 7 7 17'), TUNE = icon('M4 8h9M19 8h1M4 16h1M11 16h9M16 5.500v5M8 13.500v5');
const pointer = (color, size) => `<svg width="${size}" viewBox="-1 -1 21 29" style="display:block;filter:drop-shadow(0 4px 6px #0006)"><path d="M1 1v24.500l6.900-6.600H18z" fill="${color}" stroke="#fff" stroke-width="1.800" stroke-linejoin="round"/></svg>`;
const lights = '<span class="lights"><i></i><i></i><i></i></span>';
const mark = (letter, color) => `<i class="mark" style="background:${color}">${letter}</i>`;

const group = (name, title, icon, on) => `<span class="grp ${on ? 'on' : ''}" style="--c:${AGENTS[name]}"><b>${name}</b><span class="tab">${icon}${title}${on ? X : ''}</span></span>`;
const win = ({ x, y, w, groups, url, page }) => `<div class="win" style="left:${x}px;top:${y}px;width:${w}px"><div class="strip">${lights}${groups}${PLUS}</div>
  <div class="bar">${BACK}${ON}${AGAIN}<span class="url">${TUNE}${url}</span>${logo(24)}<i class="me">S</i></div><img src="${page}" width="${w}"></div>`;
const over = (src, x, y, w, more = '') => `<img class="over" src="${src}" style="left:${x}px;top:${y}px;width:${w}px;${more}">`;

// The agent's side of the first picture. What the tool says there is taken from its real answer.
const terminal = answer => {
  const list = answer.split('New:\n')[1].split('\nGone:');
  const now = list[0].split('\n').map(l => l.replace(/^- /, '')).join(', '), gone = list[1].trim().split('\n')[0].replace(/^text /, '');
  return `<div class="term" style="left:56px;top:322px;width:440px">${`<div class="cap">${lights}Claude Code</div>`}<div class="log">
    <p class="ask">&gt; does the promo code still work?</p>
    <p><i style="color:#7fdc9a">●</i> openbrowsable - click "Apply"</p>
    <p class="r">└ New: ${now}<br>&nbsp; Gone: ${gone}</p>
    <p><i>●</i> Yes. SAVE20 takes 20% off,<br>&nbsp; and the total is right.</p></div></div>`;
};

// The logo as a browser window: a face for a page, the glowing border of a tab an agent holds, and
// a tab group and a pointer for each agent. For the two pictures the store shows on their own.
const being = ({ w, h, r, bar, eye, look, dots, tabs }) => {
  const [tx, tw] = tabs, top = bar * .28, k = bar * .3, [ew, eh, gap] = eye, [ex, ey] = look;
  const pills = Object.values(AGENTS).map((c, i) => `<rect x="${tx + tw + k * 1.7 + i * bar * .98}" y="${bar * .33}" width="${bar * .8}" height="${bar * .4}" rx="${bar * .13}" fill="${c}"/>`).join('');
  return `<div class="halo" style="width:${w}px;height:${h}px;border-radius:${r}px"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="border-radius:${r}px;display:block"><rect width="${w}" height="${h}" fill="#2b2b33"/>
    <path d="M0 ${bar}H${tx - k}Q${tx} ${bar} ${tx} ${bar - k}V${top + k}Q${tx} ${top} ${tx + k} ${top}H${tx + tw - k}Q${tx + tw} ${top} ${tx + tw} ${top + k}V${bar - k}Q${tx + tw} ${bar} ${tx + tw + k} ${bar}H${w}V${h}H0Z" fill="${BRAND}"/>
    ${['#ff5f57', '#febc2e', '#28c840'].map((c, i) => `<circle cx="${dots[0] + i * dots[1]}" cy="${bar * .53}" r="${dots[1] * .33}" fill="${c}"/>`).join('')}${pills}
    <rect x="${ex}" y="${ey}" width="${ew}" height="${eh}" rx="${ew / 2}" fill="${INK}"/><rect x="${ex + ew + gap}" y="${ey}" width="${ew}" height="${eh}" rx="${ew / 2}" fill="${INK}"/></svg></div>`;
};
const at = (x, y, what) => `<div style="position:absolute;left:${x}px;top:${y}px">${what}</div>`;

export const STYLE = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@800&display=block"><style>
  * { box-sizing: border-box; margin: 0 } body { position: relative; overflow: hidden; height: 100vh; background: ${BRAND}; color: ${INK}; font: 16px system-ui; -webkit-font-smoothing: antialiased } body.ink { background: ${INK}; color: #f7f6f2 } body.pale { background: #eceeff }
  img { display: block } i { font-style: normal } h1 { position: absolute; font: 800 68px/1.02 "Hanken Grotesk"; letter-spacing: -.025em; white-space: nowrap }
  .win, .over, .term, .card { position: absolute; border-radius: 16px; overflow: hidden; box-shadow: 0 2px 6px #14143326, 0 26px 60px #1414334d } .ink .win { box-shadow: none } .ink .over { box-shadow: 0 30px 80px #000c }
  .win { background: #fff; color: #202124 } .strip { display: flex; align-items: flex-end; height: 50px; padding: 0 16px; background: #dcdef0 } .lights { display: flex; gap: 8px; align-self: center; margin-right: 18px } .lights i { width: 13px; height: 13px; border-radius: 50%; background: #ff5f57 } .lights i + i { background: #febc2e } .lights i + i + i { background: #28c840 }
  .grp { display: flex; align-items: center; height: 42px; border-bottom: 3px solid var(--c) } .grp b { margin-right: 7px; padding: 4px 10px 5px; border-radius: 8px; background: var(--c); color: #fff; font: 600 15px/1.2 system-ui } .tab { display: flex; align-items: center; gap: 9px; height: 39px; padding: 0 14px; font-size: 15px } .grp.on .tab { background: #fff; border-radius: 11px 11px 0 0 }
  .ic { width: 19px; height: 19px; flex: none; fill: none; stroke: #5b5e66; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round } .tab .ic { width: 15px; margin-left: 14px } .strip > .ic { align-self: center; margin-left: 12px } .mark { display: grid; place-items: center; width: 19px; height: 19px; border-radius: 5px; color: #fff; font: 700 12px Georgia, serif }
  .bar { display: flex; align-items: center; gap: 16px; height: 44px; padding: 0 16px; border-bottom: 1px solid #e4e5ee } .bar .ic:nth-child(2) { opacity: .4 } .url { display: flex; align-items: center; gap: 10px; flex: 1; height: 31px; padding: 0 13px; border-radius: 16px; background: #eef0f8; font-size: 15px } .url .ic { width: 15px } .me { display: grid; place-items: center; width: 25px; height: 25px; border-radius: 50%; background: #3f4a8a; color: #fff; font: 600 12px system-ui }
  .term { background: #1d1c1f; color: #eceae6; font: 17px/1.5 ui-monospace, "SF Mono", Menlo, monospace } .term .cap { display: flex; align-items: center; height: 44px; padding: 0 16px; background: #2a292d; color: #cfccd0; font: 600 15px system-ui } .log { padding: 18px 20px 22px } .log p + p { margin-top: 13px } .ask { color: #a5a2a8 } .r { color: #7fdc9a; padding-left: 20px }
  .halo { position: relative } .halo::before { content: ""; position: absolute; inset: -7px; border-radius: inherit; background: conic-gradient(from 210deg, #1a73e8, #6d5bff, #9334e6, #6d5bff, #1a73e8, #00a3a3, #188038, #00a3a3, #1a73e8) } .halo::after { content: ""; position: absolute; z-index: -1; inset: -20px; border-radius: inherit; background: conic-gradient(from 210deg, #1a73e8, #6d5bff, #9334e6, #6d5bff, #1a73e8, #00a3a3, #188038, #00a3a3, #1a73e8); filter: blur(34px); opacity: .75 } .halo svg { position: relative }
</style>`;

// What chat apps show beside a link to the website. Some cut it to the square in the middle, so
// everything that matters is in there.
export const share = [1200, 630, 'ink', `${at(385, 78, being({ w: 430, h: 262, r: 29, bar: 66, eye: [35, 88, 35], look: [175, 120], dots: [33, 20], tabs: [106, 88] }))}${at(742, 234, pointer(AGENTS['Claude Code'], 78))}${at(346, 214, pointer(AGENTS.Antigravity, 58))}${at(790, 112, pointer(AGENTS.opencode, 50))}
  <h1 style="left:0;right:0;top:414px;text-align:center;font-size:60px;line-height:1.08">Let your coding agent<br>check its own work</h1>`];

export function pictures(s) {
  const L = `localhost:${s.port}`, birch = mark('B', '#1f4a3b'), harbor = mark('H', '#27408b'), sprint = mark('S', '#5b3aa8');
  const column = (i, name, title, icon, page) => { const x = 56 + i * 402; return `<div class="lane" style="position:absolute;left:${x}px;top:190px;width:364px">${group(name, title, icon, 1)}</div><div class="card" style="left:${x}px;top:240px;border-radius:0 0 16px 16px"><img src="${page}" width="364"></div>`; };
  return {
    '1-check': [1280, 800, '', `<h1 style="left:56px;top:56px">Your agent checks its own work</h1>${win({ x: 300, y: 168, w: 924, groups: group('Claude Code', 'Your cart', birch, 1), url: `${L}/cart`, page: s.cart })}${terminal(s.answer)}`],
    '2-ask': [1280, 800, 'ink', `<h1 style="left:56px;top:56px">It asks before it buys or sends</h1>${win({ x: 56, y: 181, w: 900, groups: group('Claude Code', 'Checkout', birch, 1), url: `birch.${L}/checkout`, page: s.checkout })}${over(s.question, 520, 335, 704)}`],
    '3-tabs': [1280, 800, '', `<style>.lane { height: 50px; padding: 0 12px 0 10px; border-radius: 14px 14px 0 0; background: #dcdef0 } .lane .grp { height: 50px; border-bottom-width: 4px } .lane .grp b { margin-top: 7px; font-size: 18px } .lane .tab { flex: 1; align-self: flex-end; height: 38px; font-size: 17px } .lane .tab .ic { margin-left: auto } .lane .grp.on .tab { border-radius: 12px 12px 0 0 }</style><h1 style="left:56px;top:56px">Each agent keeps to its own tabs</h1>
      ${column(0, 'Claude Code', 'Your cart', birch, s.slimCart)}${column(1, 'Antigravity', 'Sign up', harbor, s.slimSignup)}${column(2, 'opencode', 'Sprint 14', sprint, s.slimBoard)}`],
    '4-login': [1280, 800, 'pale', `<h1 style="left:56px;top:88px;font-size:80px">You log in,<br>it carries on</h1>${win({ x: 600, y: 92, w: 900, groups: group('Antigravity', 'Log in', harbor, 1), url: `staging.${L}/login`, page: s.login })}${over(s.handover, 56, 308, 660)}${at(1072, 640, pointer('#000', 26))}`],
    '5-rules': [1280, 800, 'ink', `<h1 style="left:56px;top:138px;font-size:96px">You set<br>the rules</h1>${at(66, 420, `<div style="border-radius:58px;box-shadow:0 0 0 10px #fff">${logo(240)}</div>`)}${over(s.rules, 624, 56, 600)}`],
    tile: [440, 280, 'ink', `${at(80, 52, being({ w: 280, h: 176, r: 24, bar: 46, eye: [24, 58, 24], look: [114, 80], dots: [22, 14], tabs: [70, 46] }))}${at(296, 172, pointer(AGENTS['Claude Code'], 54))}${at(50, 156, pointer(AGENTS.Antigravity, 40))}${at(352, 84, pointer(AGENTS.opencode, 36))}`],
    marquee: [1400, 560, 'ink', `${at(360, 86, being({ w: 680, h: 388, r: 46, bar: 104, eye: [56, 140, 56], look: [276, 178], dots: [52, 32], tabs: [168, 140] }))}${at(910, 330, pointer(AGENTS['Claude Code'], 118))}${at(292, 300, pointer(AGENTS.Antigravity, 88))}${at(1016, 148, pointer(AGENTS.opencode, 78))}`],
  };
}
