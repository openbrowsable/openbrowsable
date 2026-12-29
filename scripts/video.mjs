// Makes the launch film: node scripts/video.mjs [wide] [tall] [square]
//   --at=1.5,20   only stills at these seconds, for a look     --every=1   a still for each so many seconds
//   --draft       30 pictures a second, without the blur of fast things
//   --web         small copies of the finished wide and square films for the website, with a picture and captions
// video/scenes.js tells the story, video/plan.js says when, video/voice.py reads video/script.json aloud
// and video/mix.py puts the voice, the music and the small sounds together. The screens are the real
// ones: the extension's own cards, border and pointer, over the made-up apps of the store pictures.
//   VOICE   a folder with the voice's lines, from voice.py       SOUND   the finished sound, from mix.py
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus, tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES } from './store/pages.mjs';
import { STATES } from './video/pages.mjs';
import { LENGTH, plan } from './video/plan.js';

const root = fileURLToPath(new URL('..', import.meta.url)), out = join(root, 'dist/video/v2'), VOICE = process.env.VOICE ?? join(out, 'voice.json'), SOUND = process.env.SOUND ?? join(out, 'sound.wav');
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHAPES = { wide: [1920, 1080], tall: [1080, 1920], square: [1080, 1080] };
const args = process.argv.slice(2), opt = name => args.find(a => a.startsWith(`--${name}`))?.split('=')[1];
const shapes = args.filter(a => a in SHAPES).length ? args.filter(a => a in SHAPES) : ['wide'];
const DRAFT = args.includes('--draft'), FPS = DRAFT ? 30 : 60;
const TAKES = DRAFT ? 1 : 8;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// The border, the label and the pointer that the extension gives a page an agent works on, from its
// own code. Only their movement is taken over, so that every frame is the same each time.
const presence = (() => {
  const src = readFileSync(join(root, 'extension/src/presence.js'), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
  const colors = readFileSync(join(root, 'extension/src/util.js'), 'utf8').match(/COLORS = (\{.*?\});/)[1];
  const chrome = { runtime: { getManifest: () => ({ name: 'OpenBrowsable' }) }, tabs: { onActivated: { addListener() {} } } };
  return new Function('chrome', 'sleep', 'hooks', 'send', 'stateOf', `const COLORS = ${colors};${src};return { still, pointer };`)(chrome, sleep, {}, null, null);
})();
const PRESENCE = Object.fromEntries([['Claude Code', 'blue'], ['Antigravity', 'green'], ['opencode', 'purple']].map(([agent, color]) => [agent,
  `${presence.still({ agent, color })} ${presence.pointer({ agent, color }, { x: 0, y: 0 })}
   html::before { transform: translate(var(--px, -99px), var(--py, -99px)) matrix(1, 1, 0, 1, 0, 0) scale(var(--ps, 1)) !important; transition: none !important }
   head::before { transform: rotate(var(--turn, 0deg)) !important }`]));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const stub = state => `<script>chrome.runtime = { sendMessage: async () => ({ value: ${JSON.stringify(state)} }), onMessage: { addListener() {} } }</script><style>*, *::before { animation: none !important; transition: none !important }</style>`;
const server = createServer((q, r) => {
  const path = new URL(q.url, 'http://x').pathname, [, first, ...rest] = path.split('/');
  const send = (type, body) => { r.writeHead(200, { 'content-type': `${type}; charset=utf-8` }); r.end(body); };
  if (path === '/presence.json') return send('application/json', JSON.stringify(PRESENCE));
  if (path === '/voice.json') return send('application/json', readFileSync(VOICE));
  if (PAGES[path]) return send('text/html', PAGES[path]);
  const base = first === 'film' ? 'scripts/video' : first in STATES ? 'extension' : null, file = base && normalize(join(root, base, rest.join('/')));
  if (!file || !file.startsWith(join(root, base)) || !existsSync(file)) { r.writeHead(404); return r.end(); }
  const body = readFileSync(file);
  send(TYPES[extname(file)] ?? 'application/octet-stream', extname(file) === '.html' && base === 'extension' ? String(body).replace('<meta charset="utf-8">', m => m + stub(STATES[first])) : body);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));

// A Chrome of its own, apart from the user's.
async function browser([width, height], shape) {
  const dir = mkdtempSync(join(tmpdir(), 'ob-video-'));
  const child = spawn(CHROME, ['--headless=new', `--user-data-dir=${dir}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--mute-audio',
    '--hide-scrollbars', '--disable-lcd-text', '--force-color-profile=srgb', `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore' });
  const close = async () => { const gone = new Promise(r => child.once('exit', r)); child.kill(); await Promise.race([gone, sleep(4000)]); for (let i = 0; i < 10; i++) try { rmSync(dir, { recursive: true, force: true }); break; } catch { await sleep(200); } };
  try {
    let port; for (let i = 0; i < 200 && !port; i++) { try { port = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { await sleep(50); } }
    const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
    const ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map(); let n = 0, broken = null;
    await new Promise((yes, no) => { ws.onopen = yes; ws.onerror = no; });
    ws.onmessage = e => { const d = JSON.parse(e.data); if (d.method === 'Runtime.exceptionThrown') broken = d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text; waiting.get(d.id)?.(d); };
    const cdp = (method, params = {}) => new Promise((yes, no) => { waiting.set(++n, d => { waiting.delete(d.id); d.error ? no(new Error(`${method}: ${d.error.message}`)) : yes(d.result); }); ws.send(JSON.stringify({ id: n, method, params })); });
    const run = async expression => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
    await cdp('Runtime.enable'); await cdp('Page.enable');
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/film/film.html?shape=${shape}` });
    for (let i = 0; ; i++) { if (await run('window.ready === true').catch(() => false)) break; if (broken || i > 150) throw new Error(broken ?? 'The film did not load'); await sleep(100); }
    const shot = async (t, format = 'jpeg') => { await run(`seek(${t})`); return Buffer.from((await cdp('Page.captureScreenshot', { format, ...(format === 'jpeg' && { quality: 96 }) })).data, 'base64'); };
    return { shot, run, close };
  } catch (e) { await close(); throw e; }
}

const ffmpeg = (list, input) => new Promise((yes, no) => {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...list], { stdio: [input ? 'pipe' : 'ignore', 'inherit', 'inherit'] });
  p.once('exit', code => (code ? no(new Error(`ffmpeg ended with ${code}`)) : yes()));
  input?.(p.stdin).catch(no);
});

mkdirSync(out, { recursive: true });
if (args.includes('--web')) {
  const web = join(root, 'site/film'), { LINES } = await import('./video/plan.js'), voice = JSON.parse(readFileSync(VOICE)); mkdirSync(web, { recursive: true });
  const time = s => new Date(s * 1000).toISOString().slice(11, 23);
  const cues = JSON.parse(readFileSync(join(root, 'scripts/video/script.json'))).flatMap(([key, text]) => {
    // [name](/how it sounds/) is for the voice. Each sentence is one caption, up to the voice's own full stop.
    const said = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').match(/[^.]+\./g).map(s => s.trim()), { words } = voice.find(l => l.key === key), stops = words.flatMap((w, i) => (w[0] === '.' ? [i] : []));
    if (said.length !== stops.length) throw new Error(`"${key}": the captions do not match the voice`);
    return said.map((s, i) => `${time(LINES[key] + Math.max(0, words[i ? stops[i - 1] + 1 : 0][1]))} --> ${time(LINES[key] + words[stops[i]][1])}\n${s}\n`);
  });
  writeFileSync(join(web, 'launch.vtt'), `WEBVTT\n\n${cues.join('\n')}`);
  await Promise.all([['wide', '', 1920, 1280], ['square', '-square', 900, 900]].flatMap(([shape, name, width, poster]) => {
    const film = join(out, `openbrowsable-launch-${shape}.mp4`);
    return [
      ffmpeg(['-i', film, '-threads', '6', '-vf', `scale=${width}:-2`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', join(web, `launch${name}.mp4`)]),
      ffmpeg(['-ss', '48.6', '-i', film, '-frames:v', '1', '-vf', `scale=${poster}:-2`, '-q:v', '4', join(web, `launch${name}.jpg`)]),
    ];
  }));
  process.exit();
}
if (args.includes('--plan')) { const { BAR, LINES, MUSIC, bar } = await import('./video/plan.js'); console.log(JSON.stringify({ ...MUSIC, calm: [bar(21), bar(22.5)], length: LENGTH, bar: BAR, lines: LINES, sounds: plan(JSON.parse(readFileSync(VOICE))).sounds })); server.close(); process.exit(); }
try {
  const stills = opt('at')?.split(',').map(Number) ?? (opt('every') ? Array.from({ length: Math.ceil(LENGTH / opt('every')) }, (_, i) => i * opt('every') + Number(opt('from') ?? 0)) : null);
  if (stills) {
    const dir = join(out, 'stills'), hands = Math.max(1, Math.floor(6 / shapes.length)); mkdirSync(dir, { recursive: true });
    await Promise.all(shapes.flatMap(shape => Array.from({ length: Math.min(hands, stills.length) }, async (_, i) => {
      const b = await browser(SHAPES[shape], shape);
      try { for (const t of stills.filter((_, k) => k % hands === i)) writeFileSync(join(dir, `${shape}-${t.toFixed(2).padStart(5, '0')}.jpg`), await b.shot(t)); } finally { await b.close(); }
    })));
  } else {
    for (const shape of shapes) {
      const total = LENGTH * FPS, workers = Math.min(6, Math.max(1, cpus().length >> 1)), part = i => join(out, `${shape}-${i}.mp4`), began = Date.now();
      await Promise.all(Array.from({ length: workers }, async (_, i) => {
        const b = await browser(SHAPES[shape], shape), from = Math.round(total * i / workers), to = Math.round(total * (i + 1) / workers);
        try {
          await ffmpeg(['-f', 'image2pipe', '-framerate', String(FPS * TAKES), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-vf', `${TAKES > 1 ? `tmix=frames=${TAKES},select='eq(mod(n\\,${TAKES})\\,${TAKES - 1})',setpts=N/${FPS}/TB,` : ''}scale=in_range=full:out_range=tv:out_color_matrix=bt709`, '-r', String(FPS), part(i)],
            async pipe => {
              const write = async picture => { if (!pipe.write(picture)) await new Promise(r => pipe.once('drain', r)); };
              for (let f = from; f < to; f++) {
                // The shutter is open for half a frame. What moves fast is taken up to eight times in it, and so leaves a trail.
                const far = TAKES > 1 ? await b.run(`pace(${f / FPS}, ${.5 / FPS})`) : 0, n = far < 1.5 ? 1 : far < 4 ? 2 : far < 14 ? 4 : TAKES;
                for (let k = 0; k < (TAKES > 1 ? n : 1); k++) { const picture = await b.shot((f + .5 * k / n) / FPS); for (let c = 0; c < (TAKES > 1 ? TAKES / n : 1); c++) await write(picture); }
              }
              pipe.end();
            });
        } finally { await b.close(); }
      }));
      const list = join(out, `${shape}.txt`), file = join(out, `openbrowsable-launch-${shape}${DRAFT ? '-draft' : ''}.mp4`);
      writeFileSync(list, Array.from({ length: workers }, (_, i) => `file '${part(i)}'`).join('\n'));
      await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, ...(existsSync(SOUND) ? ['-i', SOUND, '-c:a', 'aac', '-b:a', '256k'] : []), '-c:v', 'copy', '-t', String(LENGTH), '-movflags', '+faststart', file]);
      for (const f of [list, ...Array.from({ length: workers }, (_, i) => part(i))]) rmSync(f, { force: true });
      console.log(`${file}  ${((Date.now() - began) / 1000).toFixed(0)} s`);
    }
  }
} finally { server.close(); server.closeAllConnections(); }
