// A failure the agent should read and act on, as opposed to a bug.
// If the message can quote the page or typed text, brief is what goes in the log instead.
export class ToolError extends Error {
  constructor(message, brief) { super(message); this.brief = brief; }
}

// The colours Chrome gives tab groups, so everything matches the agent's group.
// Agents get them in this order.
export const COLORS = { blue: [26, 115, 232], green: [24, 128, 56], purple: [147, 52, 230], orange: [232, 113, 10], cyan: [0, 123, 131], pink: [208, 24, 132], yellow: [249, 171, 0], red: [217, 48, 37] };

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const squash = s => String(s ?? '').replace(/\s+/g, ' ').trim();
export const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// Runs jobs for the same key one after another.
export function lanes() {
  const tails = new Map();
  return (key, job) => {
    const run = (tails.get(key) ?? Promise.resolve()).then(job, job);
    const tail = run.catch(() => {}).then(() => { if (tails.get(key) === tail) tails.delete(key); });
    tails.set(key, tail);
    return run;
  };
}
