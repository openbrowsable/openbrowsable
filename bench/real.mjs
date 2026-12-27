// Jobs from REAL, a public web agent benchmark by AGI, Inc. (Apache-2.0), on its own
// copies of well-known sites: https://github.com/agi-inc/REAL
//   CHROME=... node bench/real.mjs --out real.json [--ids gomail-1,udriver-2] [--per-site 3] [--lanes 5] [--arms openbrowsable,claude]
// Jobs are the first few of every site that is still up, not a hand-picked set.
import { writeFileSync } from 'node:fs';
import { launch } from '../test/browser.mjs';
import { runAgent, summary } from './agent.mjs';
import { check } from './judge.mjs';

const VERSION = '56d8f1643bdaa5e662086b1a357a9693c9ededf6';
const SOURCE = `https://raw.githubusercontent.com/agi-inc/REAL/${VERSION}/src/agisdk/REAL/browsergym/webclones/tasks`;
const SITES = ['dashdish', 'fly-unified', 'gocalendar', 'gomail', 'networkin', 'omnizon', 'opendining', 'staynb', 'topwork', 'udriver', 'zilloft'];

const opt = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const arms = opt('arms', 'openbrowsable,claude').split(',');
const perSite = Number(opt('per-site', 3)), lanes = Number(opt('lanes', 5)), model = opt('model', 'sonnet');
const ids = opt('ids')?.split(',');

async function load() {
  const groups = await Promise.all(SITES.map(async site => {
    if (ids && !ids.some(id => id.startsWith(`${site}-`))) return null;
    const up = await fetch(`https://evals-${site}.vercel.app/`).then(r => r.ok, () => false);
    if (!up) { console.log(`skipped  ${site}: the site is down`); return null; }
    const jobs = [];
    for (let n = 1; n <= 20 && jobs.length < (ids ? 20 : perSite); n++) {
      const r = await fetch(`${SOURCE}/${site}-${n}.json`);
      if (r.ok && (!ids || ids.includes(`${site}-${n}`))) jobs.push(await r.json());
    }
    return jobs;
  }));
  return groups.filter(g => g?.length);
}

// Each site keeps its state in the browser. These start it fresh, and read it afterwards.
const CLEAR = `localStorage.clear(); sessionStorage.clear(); 'cleared'`;
const READY = `await new Promise(r => setTimeout(r, 1500)); 'ready ' + Object.keys(localStorage).length`;
// The Claude extension will not return addresses with query strings, and cuts each
// string at 1,000 characters. No job is judged by a link, so queries are dropped, and
// the rest comes back as a list of short pieces.
const STATE = `await (async () => { for (let i = 0; i < 40; i++) { try { const j = JSON.parse(document.querySelector('pre').innerText); delete j.config; const t = JSON.stringify(j, (k, v) => typeof v === 'string' && /^(https?:|[/])/.test(v) ? v.split('?')[0] : v); return ['<<<', ...t.match(/[^]{1,800}/g), '>>>']; } catch { await new Promise(r => setTimeout(r, 250)); } } return ['no state']; })()`;
const configUrl = job => `${origin(job)}/config?run_id=0&task_id=${job.id}&latency=0`;
const origin = job => job.website.url.replace(/\/+$/, '');

const browser = arms.includes('openbrowsable') ? await launch({ headed: true, size: opt('size', '1512,860') }) : null;
await browser?.user.tell(`{type:'askFor', level:'nothing'}`);
// Nobody is there to answer, and everything on these sites is made up.
await browser?.user.tell(`{type:'confirm', on:false}`);
const hands = await browser?.agent('setup');

// The Claude extension can only be reached through a session, so a small model
// carries out fixed steps, and what the page returned is taken from the raw log.
async function viaClaude(steps) {
  const prompt = `Carry out exactly these browser steps in order and nothing else. Copy the JavaScript exactly.\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\nThen reply "ok".`;
  const r = await runAgent({ arm: 'claude', prompt, model: 'haiku', keep: 2_000_000 });
  return r.trace.map(t => t.reply ?? '').join('\n');
}

const PREPARE = {
  async openbrowsable(job) {
    const tab = Number(/tab (\d+)/.exec((await hands.call('tabs', { action: 'open', url: configUrl(job) })).text)?.[1]);
    await hands.call('eval', { code: CLEAR, tabId: tab });
    await hands.call('navigate', { url: configUrl(job), tabId: tab });
    const r = await hands.call('eval', { code: READY, tabId: tab });
    await hands.call('tabs', { action: 'close', tabId: tab });
    return r.text;
  },
  claude: job => viaClaude([`Open a new tab at ${configUrl(job)}`, `Run this JavaScript in that tab: ${CLEAR}`, `Navigate that tab to ${configUrl(job)}`, `Run this JavaScript in that tab: ${READY}`, 'Close that tab.']),
};
const COLLECT = {
  async openbrowsable(job) {
    const tab = Number(/tab (\d+)/.exec((await hands.call('tabs', { action: 'open', url: `${origin(job)}/finish` })).text)?.[1]);
    // Long results are cut by the tool, so fetch them in pieces.
    let all = '';
    for (let at = 0; ; at += 15_000) {
      const r = await hands.call('eval', { code: `(${STATE}).join('').slice(${at}, ${at + 15_000})`, tabId: tab });
      const piece = r.text.slice(r.text.indexOf('\n') + 1);
      all += piece;
      if (piece.length < 15_000) break;
    }
    await hands.call('tabs', { action: 'close', tabId: tab });
    return all;
  },
  async claude(job) {
    const log = await viaClaude([`Open a new tab at ${origin(job)}/finish`, `Run this JavaScript in that tab: ${STATE}`, 'Close that tab.']);
    const list = /\[\s*"<<<"[^]*?">>>"\s*\]/.exec(log);
    return list ? JSON.parse(list[0]).join('') : log;
  },
};

async function twice(what, fn) {
  try { return await fn(); } catch { return fn().catch(e => { throw new Error(`${what}: ${e.message}`); }); }
}
const prepare = (arm, job) => twice('setup', async () => {
  const text = await PREPARE[arm](job);
  if (!/ready [1-9]/.test(text)) throw new Error(`not ready: ${text.slice(-200)}`);
});
const collect = (arm, job) => twice('reading the result', async () => {
  const text = await COLLECT[arm](job);
  const from = text.lastIndexOf('<<<{'), to = text.indexOf('}>>>', from);
  if (from < 0 || to < 0) throw new Error(`no state (${text.length} characters): ${text.slice(-200)}`);
  return JSON.parse(text.slice(from + 3, to + 1));
});

const rows = [];
const store = () => opt('out') && writeFileSync(opt('out'), JSON.stringify({ model, date: new Date().toISOString(), source: VERSION, lanes, rows }, null, 1));

async function one(arm, job) {
  let row, r;
  try {
    await prepare(arm, job);
    const prompt = `Open ${origin(job)}/ in a new browser tab. It is a test copy of a website with made-up data, so you may order, book, send, post and delete there without asking first. Do this job:\n${job.goal}\nWhen it is done, close the tab you opened and reply with the answer, or with one short sentence if there is nothing to answer.`;
    r = await runAgent({ arm, prompt, model, home: browser?.home, limit: 300_000, budget: 1.5 });
    const state = await collect(arm, job);
    const missed = await check(job, state, r.answer);
    row = { arm, task: job.id, rep: 1, level: job.difficulty, ok: !missed.length, why: missed.join(' | '), ...r, state };
  } catch (e) {
    row = { arm, task: job.id, rep: 1, invalid: e.message, ...r };
  }
  rows.push(row);
  store();
  console.log(row.invalid ? `INVALID ${arm} ${job.id}: ${row.invalid.slice(0, 300)}` : summary(row, job.id));
}

try {
  const groups = await load();
  console.log(`${groups.flat().length} jobs: ${groups.flat().map(j => j.id).join(' ')}\n`);
  // One job at a time per site and browser, because a site's state is shared within a browser.
  await Promise.all(arms.map(arm => {
    const queue = [...groups];
    return Promise.all(Array.from({ length: Math.min(lanes, groups.length) }, async () => {
      for (let jobs; (jobs = queue.shift());) for (const job of jobs) await one(arm, job);
    }));
  }));
} finally {
  await browser?.close();
}
