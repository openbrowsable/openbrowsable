// Same model, same jobs, two ways to reach a browser.
//   CHROME=... node bench/run.mjs --out results.json [--tasks form,shop] [--reps 3] [--arms openbrowsable,claude] [--lanes 1]
// The Claude extension has to be connected in your own Chrome. OpenBrowsable gets a throwaway one.
import { writeFileSync } from 'node:fs';
import { launch } from '../test/browser.mjs';
import { runAgent, summary } from './agent.mjs';
import { TASKS, startSite } from './site.mjs';

const opt = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const tasks = opt('tasks', Object.keys(TASKS).join()).split(',');
const arms = opt('arms', 'openbrowsable,claude').split(',');
const reps = Number(opt('reps', 1)), lanes = Number(opt('lanes', 1)), model = opt('model', 'sonnet');

const site = await startSite();
const browser = arms.includes('openbrowsable') ? await launch({ headed: true }) : null;
await browser?.user.tell(`{type:'askFor', level:'nothing'}`);
// Nobody is there to answer, and everything on these sites is made up.
await browser?.user.tell(`{type:'confirm', on:false}`);

async function one(arm, task, rep) {
  const id = `${arm}-${task}-${rep}-${Math.random().toString(36).slice(2, 8)}`;
  site.begin(id);
  const prompt = `Open http://localhost:${site.port}/r/${id}/${task} in a new browser tab and do this job:\n${TASKS[task].ask}\nWhen it is done, close the tab you opened and reply with one short sentence.`;
  const r = await runAgent({ arm, prompt, model, home: browser?.home });
  const row = { arm, task, rep, ok: site.check(id, task, r.answer), ...r, events: site.events(id) };
  console.log(summary(row, `${task} #${rep}`));
  return row;
}

// Both arms work through the same list at the same time, so a slow moment at the
// model provider hits both.
const rows = [];
await Promise.all(arms.map(async arm => {
  const queue = Array.from({ length: reps }, (_, r) => tasks.map(t => [t, r + 1])).flat();
  await Promise.all(Array.from({ length: lanes }, async () => {
    for (let next; (next = queue.shift());) rows.push(await one(arm, ...next));
  }));
}));
await browser?.close();
site.close();
if (opt('out')) writeFileSync(opt('out'), JSON.stringify({ model, date: new Date().toISOString(), lanes, rows }, null, 1));
