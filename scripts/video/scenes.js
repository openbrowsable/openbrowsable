// The story. Each part is told by the voice; T says when, and every thing in the room knows its way.
import { Box, Hand, Line, LOGO, Node, Page, TICK, formOf, panelOf, windowOf } from './film.js';
import { W, H, by, seg, mix, EASE } from './tools.js';
import { PRODUCTS } from './products.js';

const MX = W / 2, MY = H / 2, CART = ['Your cart', 'B', '#1f4a3b'];
const SAY = by([1240, 372], [950, 500], [950, 480]);
const LAST = by([424, 610, 778], [760, 1030, 1200], [370, 640, 808]); // the name, the words under it, the address
const typed = (text, t, a, b) => text.slice(0, Math.floor(seg(t, a, b) * text.length + 1e-6));

export function story({ T, LINES, lines }) {
  // When the voice says these words of a line, one after the other.
  const say = (key, text) => { let i = 0; const w = lines.find(l => l.key === key).words, bare = s => s.toLowerCase().replace(/[^a-z']/g, ''); return text.split(/\s+/).map(x => { while (i < w.length && bare(w[i][0]) !== bare(x)) i++; if (i >= w.length) throw new Error(`The voice does not say "${x}" there`); return LINES[key] + w[i++][1] - .06; }); };
  const hand = new Hand(), left = { align: by('left', 'center', 'center') };

  // 1. it says that it is done
  const bug = new Line('Your coding agent\njust fixed a bug.', { size: by(136, 116, 116), ink: [3, 4, 5, 6] }), bugAt = say('done', 'Your coding agent just fixed a bug');
  const ask = new Node('<div class="ask">Fix the promo code at checkout</div>', 10), reply = new Node(`<div class="reply lit">${TICK}Done. The promo code works now.</div>`, 11);
  const order = new Node(`<div class="order lit"><h3>Order summary</h3><div class="it">${PRODUCTS.lamp}<div>Arc desk lamp<p>Terracotta</p></div><span>$48.00</span></div><div class="it">${PRODUCTS.clip}<div>Cable clip<p>Holds three</p></div><span>$6.00</span></div><div class="code"><span>SAVE20</span><em>Apply</em></div><div class="row"><span>Subtotal</span><span>$54.00</span></div><div class="row"><span>Discount</span><span class="bad">-$NaN</span></div><div class="sum"><span>Total</span><span class="bad nan">$NaN</span></div></div>`, 12), nan = order.el.querySelector('.nan');
  // 2. you test it yourself
  const you = new Line('So you end up\ntesting it yourself.', { size: by(112, 108, 86), ink: [0, 1, 2, 3], ...left }), youAt = say('you', 'So you end up testing it yourself');
  // 3. meet
  const glow = new Node('<div class="glow" style="width:900px;height:900px"></div>', 1), wave = new Node('<div class="ring" style="width:900px;height:900px"></div>', 2);
  const face = new Node(`<div>${LOGO(300)}</div>`, 60), eyes = face.el.querySelector('.eyes'), dark = { from: '#17182c', to: '#17182c' }, name = new Line('OpenBrowsable', { size: 184, weight: 600, ...dark }, 61);
  const gives = new Line('It gives your agent\nthe Chrome you already use.', { size: by(92, 80, 74), ink: [0, 1, 2, 3] }), givesAt = say('meet', 'It gives your agent the Chrome you already use');
  const chrome = windowOf({ tabs: [CART, ['Inbox', 'M', '#c5482f'], ['Calendar', '31', '#2f6fd0']], url: 'birch.example/cart', src: '/cart', far: '180deg', ...by({}, { width: 640, height: 540 }, { width: 640, height: 480 }) }, 8);
  // 4. two steps
  const two = new Line('Setting it up\ntakes two steps.', { size: by(128, 122, 118), ink: [0, 1, 2, 3] }), add = new Line('Add the extension to Chrome', { size: by(84, 74, 72), ink: [0, 1, 2, 3] }), then = new Line(by('Then paste one message to your agent', 'Then paste one message\nto your agent', 'Then paste one message\nto your agent'), { size: by(84, 86, 76), ink: [0, 4, 5, 6] });
  const box = new Box([`<div class="add">${LOGO(104)}Add to Chrome</div>`, `<div style="transform:scale(1.7)">${TICK}</div>`, `<div class="say" style="width:${SAY[0]}px;height:${SAY[1]}px"><span class="hint">Message Claude Code</span><p>Set up OpenBrowsable for yourself, so that you can use my Chrome. Add it for all my projects, and keep my other MCP servers.</p><span class="send"><svg viewBox="0 0 24 24" width="46"><path d="M12 19V5M6 11l6-6 6 6"/></svg></span></div>`, `<div class="joined">${LOGO(92)}Claude Code is connected</div>`], 20);
  const pasted = box.el.querySelector('.say p'), hint = box.el.querySelector('.hint');
  // 5. it checks its own work
  const tries = new Line(by('Claude Code tries the fix in your browser', 'Claude Code tries the fix\nin your browser', 'Claude Code tries the fix\nin your browser'), { size: by(76, 88, 74), ink: [2, 3, 4, 5, 6, 7] }), wrong = new Line('The total is\nstill wrong.', { size: by(128, 124, 104), ink: [0, 1, 2], ...left }), wrongAt = say('check', 'the total is still wrong').map((x, i) => (i ? x : T.wrong));
  const shop = windowOf({ agent: 'Claude Code', tabs: [CART], url: 'localhost:3000/cart', src: '/cart', ...by({}, { width: 640, height: 640 }, { width: 640, height: 630 }) }, 15);
  const fixes = new Line(by('So it corrects the code, and checks again.', 'So it corrects the code,\nand checks again.', 'So it corrects the code,\nand checks again.'), { size: by(80, 88, 72), ink: [0, 1, 5] }), fixesAt = say('check', 'So it corrects the code and checks again');
  const diff = new Node('<div class="diff lit" style="width:' + by(1240, 1030, 1030) + 'px"><h4>src/cart.js</h4><p>const { total, rate } = cart;</p><p class="was">- const off = total * rate.percent / 100;</p><p class="now">+ const off = total * rate.off / 100;</p></div>', 18), was = diff.el.querySelector('.was'), now = diff.el.querySelector('.now');
  const works = new Node(`<div class="badge lit">${TICK}The total is right</div>`, 22);
  const bits = Array.from({ length: 46 }, (_, i) => { const r = n => { const x = Math.sin(i * 91.7 + n * 47.3) * 9871.3; return x - Math.floor(x); }; const n = new Node(`<div class="bit" style="background:${['#7b84f6', '#aeb4ff', '#4a51d8', '#17182c', '#8ec5ff', '#d9dcff'][i % 6]}"></div>`, i % 3 ? 14 : 30); return Object.assign(n, { a: -Math.PI * (.08 + .84 * r(1)), v: 900 + 1100 * r(2), spin: 300 + 700 * r(3), size: .5 + 1.1 * r(4), deep: -500 + 1100 * r(5) }); });
  // 6. you log in
  const logs = new Line('You log in, and it carries on.', { size: by(92, 80, 78), ink: [3, 4, 5, 6] }), help = panelOf('help', 24), form = formOf('/login', 352, 23), ok = new Node(`<div>${TICK}</div>`, 25);
  // 7. it asks
  const asks = new Line(by('It asks before it places an order.', 'It asks before\nit places an order.', 'It asks before\nit places an order.'), { size: by(92, 108, 88), ink: [0, 1, 2] }), till = windowOf({ agent: 'Claude Code', tabs: [['Checkout', 'B', '#1f4a3b']], url: 'birch.localhost:3000/checkout', src: '/checkout', far: '90deg', ...by({}, { width: 640, height: 640 }, { width: 640, height: 500 }) }, 26), buy = panelOf('buy', 28);
  // 8. side by side
  const own = new Line(by('Each one works in its own tabs.', 'Each one works\nin its own tabs.', 'Each one works in its own tabs.'), { size: by(92, 108, 74), ink: [0, 1, 2] }), ownAt = say('trio', 'Each one works in its own tabs');
  const lanes = [['Claude Code', CART, '/cart'], ['Antigravity', ['Sign up', 'H', '#27408b'], '/signup'], ['opencode', ['Sprint 14', 'S', '#5b3aa8'], '/board']].map(([agent, tab, src], i) => windowOf({ agent, tabs: [tab], src, width: 416, height: by(556, 548, 660), small: true, far: '90deg' }, 30 + (i === 1 ? 0 : 1))); lanes.slice(1).forEach(w => { w.el.querySelector('.far').style.display = 'none'; });
  // 9. the end
  const free = new Line('Free and open source', { size: 78, ...dark, from: '#4a51d8', to: '#8f97fb' }), pill = new Node('<div class="pill">openbrowsable.github.io</div>', 62);

  const till$ = (w, code, sum) => { w.$('input').value = code; w.$('#off').hidden = !sum; w.$('#off span:last-child').textContent = sum === '$NaN' ? '-$NaN' : '-$10.80'; const n = w.$('#total'); n.textContent = sum ?? '$54.00'; n.style.color = sum === '$NaN' ? '#e0474c' : ''; };
  const lockup = (y, s, over = false) => { if (over) return [{ x: MX, y: y - 150 * s, s: .92 * s, rz: 0 }, { x: MX, y: y + 112 * s, s: .77 * s }]; const icon = 178, gap = 46, wide = name.el.offsetWidth, x = -(icon + gap + wide) / 2; return [{ x: MX + (x + icon / 2) * s, y, s: icon / 300 * s, rz: 0 }, { x: MX + (x + icon + gap + wide / 2) * s, y: y - 8 * s, s }]; };
  const blink = (t, at) => 1 - .88 * Math.max(0, 1 - Math.abs(t - at) / .09);
  const look = (open, dx = 0) => eyes.setAttribute('transform', `translate(${dx} ${81 * (1 - open)}) scale(1 ${open})`);

  // where the three windows come to, and where they make room for the words
  const PLACES = by([-1, 0, 1].map(n => [{ x: MX + n * 590, y: 560, z: n ? 40 : -160, ry: -n * 27 }, { y: 660, s: 1.24, x: MX + n * 560 }]),
    [[{ x: 292, y: 640, z: 0, ry: 13 }, { x: 292, y: 800, s: .97 }], [{ x: 788, y: 640, z: 0, ry: -13 }, { x: 788, y: 800, s: .97 }], [{ x: MX, y: 1284, z: 30, ry: 0 }, { x: MX, y: 1392, s: .97 }]],
    [-1, 0, 1].map(n => [{ x: MX + n * 344, y: 540, z: n ? 20 : -60, ry: -n * 17 }, { y: 610, s: .77, x: MX + n * 338 }]));

  return t => {
    if (t < T.meet + .1) {
      bug.play(t, { x: MX, y: by(MY, 900, MY) }, bugAt, T.chat - .05);
      ask.go(t, [[0, { x: by(1330, 760, 800), y: by(900, 1500, 1000), z: -500, rx: 30, ry: -34, s: by(1, 1, .92), o: 0, blur: 16 }], [T.chat, { x: by(1220, 625, 650), y: by(385, 740, 380), z: 0, rx: 7, ry: -13, o: 1, blur: 0 }, 1.1], [T.order - .1, { x: by(640, 560, 560), y: by(300, 330, 110), z: -620, ry: by(30, 14, 14), blur: 5, o: .8 }, 1], [T.you - .62, { x: -900, ry: 60, o: 0 }, .62, 'in']]);
      reply.go(t, [[0, { x: by(700, 480, 480), y: by(1100, 1700, 1100), z: 200, rx: 30, ry: -30, s: by(1, .95, .92), o: 0, blur: 16 }], [T.reply, { x: by(820, MX, MX), y: by(640, 1000, 620), z: by(60, 0, 0), rx: 7, ry: -13, o: 1, blur: 0 }, 1.1], [T.order - .1, { x: by(560, MX, MX), y: by(570, 520, 246), z: -380, ry: by(30, 14, 12), blur: by(2, 0, 0) }, 1], [T.you - .56, { x: -900, ry: 60, o: 0 }, .62, 'in']]);
      const hit = [T.nan, T.try1 + .1, T.try2 + .1].filter(x => t >= x).pop(), q = hit === undefined ? 0 : Math.exp(-(t - hit) * 7) * Math.sin((t - hit) * 46);
      nan.style.transform = `scale(${1 + (hit === undefined ? 0 : .22 * Math.exp(-(t - hit) * 6))})`; nan.style.transformOrigin = '100% 60%'; nan.style.display = 'inline-block';
      order.go(t, [[0, { x: by(2500, 1700, 1700), y: by(640, 1300, 760), z: 500, ry: -88, rx: 8, s: by(1, 1.12, .84), o: 0, blur: 12 }], [T.order - .1, { x: by(1370, MX, MX), y: by(548, 1120, 690), z: 0, ry: by(-18, -14, -14), rx: 6, o: 1, blur: 0 }, 1.25], [T.you, { x: by(1400, MX, MX), z: by(80, 60, 20), ry: by(-13, -8, -8) }, 2.4, 'sine'], [T.gather, { x: MX, y: MY, z: 0, s: .14, ry: 60, rz: -30, blur: 10 }, T.meet - T.gather, 'in']]);
      order.set({ ...order.pose, x: order.pose.x + q * 16 });
      you.play(t, { x: by(560, MX, MX), y: by(520, 420, 146) }, youAt, T.gather + .1);
      const at = (x, y) => () => order.see(x, y), a = at(548, 418); hand.move(t, T.you + .35, T.gather + .1, [[0, () => by([1080, 960], [260, 1720], [180, 1010])], [T.try1 - .1, a, .8]], [T.try1, T.try2]);
    }
    if (t >= T.meet - .02 && t < T.setup + .5) {
      const k = seg(t, T.meet, T.meet + 1.5); glow.set({ s: .3 + EASE.out(k) * 2, o: (1 - k) ** 2 * .85 }); wave.set({ s: .2 + EASE.out(k) * 2.6, o: (1 - k) ** 2 * .7 });
      const [a, b] = lockup(by(MY, 900, MY), 1, by(false, true, true)), [c, d] = lockup(by(196, 330, 112), .5), off = { o: 0, y: 60 };
      face.go(t, [[0, { x: MX, y: MY, s: .16, rz: -30 }], [T.meet, { s: 1, rz: 0 }, .8, 'spring'], [T.name - .12, a, .75], [T.gives - .15, c, .95], [T.setup - .3, off, .4, 'in']], .3); look(mix(.12, 1, EASE.spring(seg(t, T.meet + .12, T.meet + .7))) * blink(t, T.gives + 1.3), 0);
      name.play(t, { ...b }, T.name); if (t > T.gives - .15) name.go(t, [[0, b], [T.gives - .15, d, .95], [T.setup - .3, off, .4, 'in']], .2);
      gives.play(t, { x: MX, y: by(408, 530, 284) }, givesAt, T.setup - .3);
      chrome.go(t, [[0, { x: MX, y: H + by(480, 600, 480), z: -300, rx: 66, s: by(1.4, 1.35, 1.3), o: 0 }], [T.chrome - .5, { y: by(1010, 1290, 860), z: 0, rx: by(38, 26, 38), s: by(1.46, 1.46, 1.36), o: 1 }, 1.5], [T.setup - .3, { y: H + 560, rx: 64, o: 0 }, .55, 'in']]);
    }
    if (t >= T.setup - .1 && t < T.check + .5) {
      two.play(t, { x: MX, y: by(MY, 900, MY) }, say('setup', 'Setting it up takes two steps'), T.add - .28);
      add.play(t, { x: MX, y: by(262, 640, 290) }, say('setup', 'Add the extension to Chrome'), T.message - .25); then.play(t, { x: MX, y: by(212, 520, 190) }, say('setup', 'then paste one message to your agent'), T.connected - .1);
      box.shape(t, [[0, { w: 150, h: 150, r: 75, fill: '#ffffff', part: -1 }], [T.add, { w: 860, h: 226, r: 113, part: 0 }, .75], [T.addClick + .1, { w: 226, h: 226, fill: '#aeb4ff', part: 1 }, .6], [T.message - .05, { w: SAY[0], h: SAY[1], r: 54, fill: '#ffffff', part: 2 }, .75], [T.connected, { w: by(1010, 930, 930), h: 200, r: 100, part: 3 }, .7]]);
      const press = [T.addClick, T.send].some(p => t >= p && t < p + .14) ? .96 : 1;
      box.go(t, [[0, { x: MX, y: by(700, 1060, 700), z: -400, rx: 40, o: 0 }], [T.add, { y: by(610, 940, 600), z: 0, rx: 12, ry: -8, o: 1 }, .8], [T.message, { y: by(600, 940, 610), rx: 8, ry: by(10, 7, 7) }, .9], [T.connected, { y: by(MY, 900, MY), rx: 6, ry: -6 }, .8], [T.check - .4, { z: 1500, o: 0, blur: 26, ry: 0 }, .42, 'in']]); box.set({ ...box.pose, s: press });
      const p = EASE.out(seg(t, T.paste, T.paste + .5)); pasted.style.opacity = p; pasted.style.filter = p < 1 ? `blur(${(1 - p) * 10}px)` : ''; hint.style.opacity = 1 - seg(t, T.paste - .05, T.paste + .05);
      const mid = (dx, dy) => () => box.see(box.pose.ax + dx, box.pose.ay + dy); hand.move(t, T.add + .3, T.connected - .1, [[0, () => by([1560, 980], [900, 1500], [980, 1000])], [T.addClick - .08, mid(190, 34), .85], [T.send - .08, mid(SAY[0] / 2 - 86, SAY[1] / 2 - 84), .8]], [T.addClick, T.send]);
    }
    if (t >= T.check - .3 && t < T.login + .6) {
      const sum = t >= T.right ? '$43.20' : t >= T.apply + .1 ? '$NaN' : null; till$(shop, t >= T.type ? typed('SAVE20', t, T.type, T.typed) : '', sum);
      tries.play(t, { x: MX, y: by(112, 410, 124) }, T.check + .15, T.wrong - .85); wrong.play(t, { x: by(520, MX, MX), y: by(540, 1370, 880) }, wrongAt, T.code - .1); fixes.play(t, { x: MX, y: by(120, 340, 112) }, fixesAt, T.login - .35);
      const total = { ...shop.spot('.box'), w: undefined, h: undefined }; delete total.w; delete total.h; const whole = shop.full({});
      shop.go(t, [[0, { x: by(1700, 1000, 1000), y: by(820, 1300, 820), z: -2600, ry: -70, rx: 24, s: by(1.5, 1.42, 1.22), o: 0, blur: 10 }], [T.check - .25, { x: MX, y: by(652, 1080, 676), z: 0, ry: by(-22, -17, -17), rx: 10, rz: 2, o: 1, blur: 0 }, 1.35], [T.check + 1, { ry: by(-11, -7, -7), rx: 6, rz: 0, s: by(1.54, 1.46, 1.25) }, 2.6, 'sine'], [T.wrong - .4, { x: by(1370, 560, 560), y: by(540, 800, 390), ...total, s: by(2.9, 3, 2.25), ry: by(-16, -10, -10), rx: 5 }, 1.05], [T.code - .15, { x: by(1520, 760, 760), y: by(730, 1240, 760), z: -700, s: by(2.1, 2.3, 1.9), ry: by(-34, -24, -24), blur: 7, o: .7 }, .9], [T.again + .15, { x: by(640, 640, 740), y: by(770, 1120, 740), z: 0, s: by(1.95, 2.15, 1.7), ry: by(14, 9, 10), rx: 5, blur: 0, o: 1 }, 1], [T.login - .3, { x: -1300, ry: 60, o: 0 }, .6, 'in']]);
      shop.$('section').style.opacity = 1 - seg(t, T.wrong - .4, T.wrong - .1) * (1 - by(1, 1, 0) * seg(t, T.code + .2, T.code + .6)); // room for the words
      shop.point(t, [[0, by([640, 420], [330, 480], [330, 430])], [T.type - .1, 'input', 1.1], [T.apply - .08, '.promo button', .7], [T.right - .5, [120, 330], .1], [T.right - .06, '.promo button', .6]], [T.type - .05, T.apply, T.right]);
      diff.go(t, [[0, { x: by(760, 480, 480), y: by(1500, 2200, 1500), z: 300, rx: -50, ry: 24, s: by(1, .93, .93), o: 0 }], [T.code - .05, { x: by(830, MX, MX), y: by(620, 860, 590), z: by(40, 0, 0), rx: 7, ry: by(13, 8, 8), o: 1 }, 1], [T.again + .05, { x: 2700, ry: -50, o: 0 }, .75, 'in']]);
      for (const [e, at] of [[was, T.minus], [now, T.plus]]) { const k = EASE.out(seg(t, at, at + .5)); e.style.opacity = k; e.style.transform = `translateX(${(1 - k) * 50}px)`; }
      works.go(t, [[0, { x: by(1400, 500, 300), y: by(780, 1540, 800), z: 200, s: .5, ry: by(-18, -9, 14), rx: 5, o: 0 }], [T.right + .12, { y: by(740, 1490, 740), s: by(1, 1.05, .82), z: 60, o: 1 }, .8, 'spring'], [T.login - .26, { x: 2700, ry: -60, o: 0 }, .55, 'in']]);
      const u = t - T.right - .1; if (u > 0 && u < 2.2) bits.forEach(n => { const drag = (1 - Math.exp(-2.6 * u)) / 2.6; n.set({ x: by(1330, MX, 420) + Math.cos(n.a) * n.v * drag * by(1.25, .95, .95), y: by(620, 1080, 600) + Math.sin(n.a) * n.v * drag + 420 * u * u * .8, z: n.deep * drag * 2.6, rx: n.spin * u * .9, ry: n.spin * u * .7, rz: n.spin * u * .3, s: n.size, o: Math.min(1, u * 12) * (1 - seg(u, 1.4, 2.1)), blur: Math.abs(n.deep) > 330 ? 4 : 0 }); });
    }
    if (t >= T.login - .1 && t < T.buy + .5) {
      logs.play(t, { x: MX, y: by(150, 370, 130) }, T.card, T.buy - .3);
      form.$('input[type=password]').value = typed('not-a-real-one', t, T.password, T.logIn - .3);
      const inn = EASE.out(seg(t, T.logIn + .15, T.logIn + .6)); form.frame.style.filter = inn > 0 ? `blur(${inn * 7}px)` : ''; form.frame.style.opacity = 1 - inn * .55;
      form.go(t, [[0, { x: by(2600, 1800, 1800), y: by(700, 800, 700), z: 200, ry: -80, rx: 6, s: by(1.85, 1.6, 1.2), o: 0 }], [T.login - .1, { x: by(1340, 600, 806), y: by(640, 780, 560), z: 0, ry: by(-17, -11, -13), rx: 5, o: 1 }, 1.15], [T.buy - .32, { x: 2700, ry: -70, o: 0 }, .55, 'in']]);
      const f = form.see(form.pose.ax, form.pose.ay); ok.go(t, [[0, { x: f[0], y: f[1], s: .4, o: 0, ry: -17 }], [T.logIn + .2, { s: by(2.3, 2, 1.7), o: 1 }, .75, 'spring'], [T.buy - .32, { x: f[0], o: 0 }, .4, 'in']], 0);
      help.go(t, [[0, { x: -600, y: by(760, 1420, 860), z: 300, ry: 80, rx: 6, s: by(1.75, 1.84, 1.14), o: 0 }], [T.card, { x: by(545, 515, 335), y: by(640, 1330, 740), z: by(0, 40, 60), ry: by(17, 9, 13), rx: 5, o: 1 }, 1.1], [T.buy - .34, { x: -900, ry: 70, o: 0 }, .55, 'in']]);
      const done = [...help.doc.querySelectorAll('.ask button')].find(x => x.textContent === 'Done');
      hand.move(t, T.card + .4, T.buy - .4, [[0, () => by([1500, 1040], [990, 1660], [1010, 1040])], [T.password - .1, () => form.on('input[type=password]', 70, 8), .8], [T.logIn - .08, () => form.on('form button', 30, 6), .3], [T.handed - .08, () => help.on(done, 10, 6), .75]], [T.password, T.logIn, T.handed]);
    }
    if (t >= T.buy - .3 && t < T.trio + .5) {
      asks.play(t, { x: MX, y: by(150, 400, 140) }, T.buy + .1, T.trio - .32);
      till.go(t, [[0, { x: MX, y: H + 420, z: -1200, rx: 50, s: by(1.42, 1.5, 1.3), o: 0 }], [T.buy - .2, { y: by(660, 1080, 680), z: -120, rx: 10, ry: 8, o: 1 }, 1.1], [T.ask - .05, { z: -760, blur: 9, o: .75 }, .8], [T.trio - .35, { y: by(-700, -1100, -700), rx: -40, o: 0 }, .6, 'in']]);
      till.point(t, [[0, by([640, 300], [480, 420], [480, 380])], [T.ask - .15, 'main button', .8]], [T.ask - .12]);
      const yes = buy.doc.querySelector('.ask button'), button = [...buy.doc.querySelectorAll('.ask button')].find(x => x.textContent.startsWith('Yes')) ?? yes; button.style.filter = t >= T.yes ? 'brightness(.92)' : '';
      buy.go(t, [[0, { x: MX, y: by(800, 1200, 800), z: 900, rx: -20, s: by(2.05, 2.1, 1.95), o: 0, blur: 22 }], [T.ask, { y: by(640, 1040, 660), z: 0, rx: 6, ry: -7, o: 1, blur: 0 }, .85], [T.yes + .2, { s: 1.5, z: -300, o: 0, blur: 14 }, .4, 'in']]);
      hand.move(t, T.ask + .35, T.yes + .3, [[0, () => by([1500, 1010], [960, 1600], [980, 1040])], [T.yes - .1, () => buy.on(button, 14, 8), .9]], [T.yes]);
    }
    if (t >= T.trio - .2 && t < T.end + .1) {
      own.play(t, { x: MX, y: by(128, 360, 124) }, ownAt, T.end - .5);
      const [a, c, d] = lanes, go = T.own + .55; lanes.forEach((w, i) => { const side = i - 1, at = [T.one, T.two3, T.three][i];
        const [p, q] = PLACES[i]; w.go(t, [[0, { x: MX + side * by(900, 600, 600), y: H + 420, z: -500, rx: 40, ry: -side * 60, s: by(1.4, 1.04, .82), o: 0, blur: 8 }], [at - .1, { ...p, rx: 5, o: 1, blur: 0 }, 1.15], [T.own - .3, q, .95], [T.end - .5, { x: MX, y: MY, s: .1, rx: 0, ry: -side * 90, rz: side * 40, blur: 8 }, .5, 'in']]); });
      till$(a, 'SAVE20', t >= go ? '$43.20' : null); a.point(t, [[0, [220, 120]], [go - .1, '.promo button', 1]], [go]);
      const f = c.$('form'), box = f.getBoundingClientRect(), sent = c.$('.sent') ?? Object.assign(c.doc.body.appendChild(c.doc.createElement('form')), { className: 'sent', innerHTML: '<h1>Check your inbox</h1><p>We sent a link to sam@example.com.</p>' }), past = t >= go + .45;
      Object.assign(sent.style, { position: 'absolute', margin: 0, left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, visibility: past ? '' : 'hidden' }); f.style.visibility = past ? 'hidden' : '';
      const b = f.querySelector('button').getBoundingClientRect(); c.point(t, [[0, [120, 90]], [go + .35, [b.left + b.width * .56, b.top + b.height * .55], 1.1]], [go + .45]);
      for (const x of d.doc.querySelectorAll('article')) x.style.transform = ''; const art = d.$('article'), cols = [...d.doc.querySelectorAll('.cols section')], from = art.getBoundingClientRect(), to = cols[1].querySelector('article').getBoundingClientRect(), k = EASE.both(seg(t, go + .4, go + 1.05)), up = Math.sin(k * Math.PI);
      art.style.transform = `translate(${(to.left - from.left) * k}px, ${(to.top - from.top) * k - up * 14}px) rotate(${up * 4}deg)`; Object.assign(art.style, { zIndex: 5 }); Object.assign(cols[0].style, { zIndex: 2, position: 'relative' });
      cols[1].querySelectorAll('article').forEach(x => { x.style.transform = `translateY(${(from.height + 10) * EASE.both(seg(t, go + .55, go + 1.05))}px)`; });
      cols[0].querySelector('h2 span').textContent = k >= 1 ? 2 : 3; cols[1].querySelector('h2 span').textContent = k >= 1 ? 4 : 3;
      d.point(t, [[0, [300, 60]], [go + .3, [from.left + from.width * .6 + (to.left - from.left) * k, from.top + from.height * .5 + (to.top - from.top) * k - up * 14], .9]], [go + .35]);
    }
    if (t >= T.end - .02) {
      const k = seg(t, T.end, T.end + 1.5), z = seg(t, T.last, T.last + 1.6), [a, b] = lockup(LAST[0], 1, by(false, true, true)); glow.set({ s: .3 + EASE.out(k) * 2, o: (1 - k) ** 2 * .8 }); wave.set({ y: mix(MY, LAST[0], z ? 1 : 0), s: .2 + EASE.out(z || k) * 2.6, o: (1 - (z || k)) ** 2 * .6 });
      const bump = 1 + .035 * Math.exp(-Math.max(0, t - T.last) * 5) * (t >= T.last ? 1 : 0) + .012 * seg(t, T.end, 60);
      face.go(t, [[0, { x: MX, y: MY, s: .16, rz: -30 }], [T.end, { s: 1, rz: 0 }, .7, 'spring'], [T.endName - .1, a, .75]], .25); face.set({ ...face.pose, s: face.pose.s * bump }); look(mix(.12, 1, EASE.spring(seg(t, T.end + .1, T.end + .6))) * blink(t, T.last + .5) * blink(t, T.last + 2.6));
      name.play(t, b, T.endName); free.play(t, { x: MX, y: LAST[1] }, say('end', "free and open source"));
      pill.go(t, [[0, { x: MX, y: LAST[2] + 82, s: .6, rx: 30, o: 0 }], [T.add2, { y: LAST[2], s: 1, rx: 0, o: 1 }, .8, 'spring']], .3); pill.set({ ...pill.pose, s: pill.pose.s * bump });
    }
  };
}
