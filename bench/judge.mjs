// Decides whether a REAL job was done, from the site's own state and the agent's answer.
import { isDeepStrictEqual } from 'node:util';
import jmespath from 'jmespath';
import { runAgent } from './agent.mjs';

// REAL's own grading prompt and pass mark. The grader is not told whose answer it is.
export async function graded(answer, rubric) {
  const prompt = `
            Given a student's answer and a rubric, help a teacher grade the answer. Keep in mind
            that the student may use different words or phrases to express the same idea.

            Student's answer: ${answer}
            Rubric: ${rubric}

            Grade the student's answer on a scale of 0 to 1, where 1 means the student's answer matches the rubric. Don't be too strict.
            Please answer only with a floating point number and nothing else.
        `;
  // Now and then the grader explains itself instead of giving a number. Ask again then.
  let said;
  for (let i = 0; i < 3; i++) {
    said = (await runAgent({ arm: 'none', prompt, model: 'sonnet' })).answer.trim();
    if (/^[01](\.\d+)?$/.test(said)) return Number(said) > 0.8;
  }
  throw new Error(`grader said: ${said.slice(0, 100)}`);
}
const same = (a, b) => isDeepStrictEqual(a, b) || (typeof a === 'boolean' && typeof b === 'number' && Number(a) === b);

export async function check(job, state, answer) {
  const missed = [];
  for (const e of job.evals) {
    if (e.type === 'jmespath') {
      let got;
      try { got = jmespath.search(state, e.query); } catch (err) { got = `query error: ${err.message}`; }
      if (!same(got, e.expected_value)) missed.push(`${e.query} gave ${JSON.stringify(got)?.slice(0, 80)}, wanted ${JSON.stringify(e.expected_value)}`);
    } else if (!(await graded(answer, e.rubric))) missed.push(`answer does not meet: ${e.rubric}`);
  }
  return missed;
}
