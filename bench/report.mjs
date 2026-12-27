// node bench/report.mjs results.json
import { readFileSync } from 'node:fs';

const { rows: all, model, lanes } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const arms = ['openbrowsable', 'claude'];
// Results from before 28 December 2026 use the name the project had then.
for (const r of all) if (r.arm === 'openbrowser') r.arm = 'openbrowsable';
// A run the harness itself could not set up or read says nothing about either side,
// so its job is left out for both.
const broken = new Set(all.filter(r => r.invalid).map(r => r.task));
for (const t of [...new Set(all.map(r => r.task))]) if (arms.some(a => !all.some(r => r.arm === a && r.task === t))) broken.add(t);
const rows = all.filter(r => !broken.has(r.task));
if (broken.size) console.log(`left out: ${[...broken].join(', ')}\n`);
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const tasks = [...new Set(rows.map(r => r.task))];
const of = (arm, task) => rows.filter(r => r.arm === arm && (!task || r.task === task));
const MEASURES = { ok: 2, seconds: 1, turns: 1, calls: 1, input: 0, output: 0, cost: 4 };

console.log(`model ${model}, ${lanes} at a time per arm, ${rows.length} runs\n`);
console.log('job            done (ours/claude)   seconds          turns          cost $');
for (const t of tasks) {
  const [a, b] = arms.map(x => of(x, t));
  const pair = (k, d) => `${mean(a.map(r => r[k] ?? 0)).toFixed(d)} / ${mean(b.map(r => r[k] ?? 0)).toFixed(d)}`;
  console.log(`${t.padEnd(14)} ${`${a.filter(r => r.ok).length}/${a.length}  ${b.filter(r => r.ok).length}/${b.length}`.padEnd(20)} ${pair('seconds', 1).padEnd(16)} ${pair('turns', 1).padEnd(14)} ${pair('cost', 3)}`);
}

// Every way of swapping the two arms within a job, or 200,000 random ones if there are too many.
function pValue(diffs) {
  const seen = Math.abs(mean(diffs));
  let extreme = 0;
  if (diffs.length > 16) {
    const tries = 200_000;
    let seed = 1;
    const coin = () => { seed = (seed * 48271) % 2147483647; return seed > 1073741823; };
    for (let i = 0; i < tries; i++) if (Math.abs(mean(diffs.map(d => (coin() ? -d : d)))) >= seen - 1e-12) extreme++;
    return (extreme + 1) / (tries + 1);
  }
  const n = 2 ** diffs.length;
  for (let bits = 0; bits < n; bits++) if (Math.abs(mean(diffs.map((d, i) => (bits >> i & 1 ? -d : d)))) >= seen - 1e-12) extreme++;
  return extreme / n;
}

console.log(`\ndone: ${arms.map(x => `${x} ${of(x).filter(r => r.ok).length}/${of(x).length}`).join(', ')}`);
for (const [k, d] of Object.entries(MEASURES)) {
  const per = tasks.map(t => arms.map(x => mean(of(x, t).map(r => r[k] ?? 0))));
  const [a, b] = [0, 1].map(i => mean(per.map(p => p[i])));
  console.log(`${k.padEnd(8)} ours ${a.toFixed(d).padStart(8)}  claude ${b.toFixed(d).padStart(8)}  difference ${(100 * (a - b) / b).toFixed(0).padStart(4)}%  p=${pValue(per.map(([x, y]) => x - y)).toFixed(3)}  ours lower in ${per.filter(([x, y]) => x < y).length}/${tasks.length} jobs`);
}
