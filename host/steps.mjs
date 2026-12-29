// The short way to write steps in a batch: {click: "e5"} instead of
// {tool: "click", args: {target: "e5"}}. The extension only ever gets the long way, so
// its rules and questions are the same for both.
import * as z from 'zod/v4';
import { TOOLS } from './tools.mjs';

const ALONE = ['batch', 'upload', 'record', 'browsers'];
const TAB = { open: 'open', close: 'close', show: 'show' };
// What a bare value stands for.
const MAIN = {
  navigate: 'url', snapshot: 'target', screenshot: 'target', find: 'query', click: 'target', hover: 'target', type: 'text', press: 'keys',
  dialog: 'accept', eval: 'code', console: 'pattern', network: 'pattern', ask_human: 'message', tabs: 'action',
};
const NAMES = [...Object.keys(TAB), ...Object.keys(TOOLS).filter(t => !ALONE.includes(t))];
const isMap = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function argsOf(name, value) {
  if (name === 'fill' && isMap(value) && !Array.isArray(value.fields)) return { fields: Object.entries(value).map(([target, v]) => ({ target, value: v })) };
  if (isMap(value)) return value;
  if (name === 'dialog') return { accept: value };
  if (value === true || value === null || value === '') return {};
  if (name === 'open') return { url: value };
  if (name in TAB) return typeof value === 'number' ? { tabId: value } : {};
  if (name === 'wait') return typeof value === 'number' ? { ms: value } : { text: value };
  if (name === 'scroll') return ['up', 'down', 'left', 'right'].includes(value) ? { direction: value } : { target: value };
  if (Array.isArray(value)) {
    if (name === 'click' || name === 'hover') return { x: value[0], y: value[1] };
    if (name === 'drag') return value.length === 4 ? { fromX: value[0], fromY: value[1], toX: value[2], toY: value[3] } : { from: value[0], to: value[1] };
  }
  if (name in MAIN) return { [MAIN[name]]: value };
  throw new Error(`"${name}" takes an object with its arguments.`);
}

function check(tool, args) {
  const input = TOOLS[tool].input, r = z.strictObject(input).safeParse(args);
  if (r.success) return args;
  const said = r.error.issues.map(i => (i.code === 'unrecognized_keys' ? `there is no ${i.keys.join(', ')}` : `${i.path.join('.') || 'arguments'}: ${i.message}`));
  throw new Error(`${tool}: ${said.join('; ')}. It takes ${Object.keys(input).join(', ')}.`);
}

function one(step) {
  if (typeof step.tool === 'string') {
    if (ALONE.includes(step.tool)) throw new Error(`${step.tool} cannot be used inside a batch. Call it by itself.`);
    if (!Object.hasOwn(TOOLS, step.tool)) throw new Error(`There is no "${step.tool}". Steps: ${NAMES.join(', ')}.`);
    return [{ tool: step.tool, args: check(step.tool, step.args ?? {}) }];
  }
  const names = Object.keys(step).filter(k => NAMES.includes(k));
  const alone = Object.keys(step).find(k => ALONE.includes(k));
  if (alone) throw new Error(`${alone} cannot be used inside a batch. Call it by itself.`);
  if (!names.length) throw new Error(`${JSON.stringify(step).slice(0, 80)} is not a step. Steps: ${NAMES.join(', ')}.`);
  const { ...more } = step;
  for (const n of names) delete more[n];
  // {click: "Save", wait: "Saved"} is two steps. Whose an extra argument would be is not clear then.
  if (names.length > 1 && Object.keys(more).some(k => k !== 'tabId')) throw new Error(`Write ${names.join(' and ')} as separate steps.`);
  return names.map(name => {
    const tool = name in TAB ? 'tabs' : name;
    return { tool, args: check(tool, { ...argsOf(name, step[name]), ...more, ...(name in TAB && { action: TAB[name] }) }) };
  });
}

export function longForm(steps) {
  const all = steps.flatMap((step, i) => {
    try { return one(step); } catch (e) { throw new Error(`Nothing was run. Step ${i + 1}: ${e.message}`); }
  });
  return { steps: all };
}
