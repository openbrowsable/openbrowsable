// Grades every written answer again, for both sides, to see how much the grader wavers.
//   node bench/regrade.mjs real.json [times]
import { readFileSync } from 'node:fs';
import { graded } from './judge.mjs';
const { rows, source } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const times = Number(process.argv[3] ?? 3);
const work = [];
for (const row of rows.filter(r => !r.invalid)) {
  const job = await (await fetch(`https://raw.githubusercontent.com/agi-inc/REAL/${source}/src/agisdk/REAL/browsergym/webclones/tasks/${row.task}.json`)).json();
  for (const e of job.evals) if (e.type !== 'jmespath') work.push({ row, rubric: e.rubric, first: !row.why.includes(e.rubric), again: [] });
}
const queue = work.flatMap(w => Array.from({ length: times }, () => w));
await Promise.all(Array.from({ length: 6 }, async () => { for (let w; (w = queue.shift());) w.again.push(await graded(w.row.answer, w.rubric)); }));
for (const w of work.sort((a, b) => a.row.task.localeCompare(b.row.task))) {
  const yes = w.again.filter(Boolean).length;
  console.log(`${w.row.task.padEnd(14)} ${w.row.arm.padEnd(12)} first ${w.first ? 'pass' : 'FAIL'}  again ${yes}/${times}${yes * 2 > times === w.first ? '' : '   <- differs'}`);
}
