// Turns accessibility nodes into outline entries. No browser calls in here.
import { squash, clip } from './util.js';

const PLAIN = new Set(['generic', 'none', 'presentation', 'LabelText', 'LayoutTable', 'LayoutTableRow', 'LayoutTableCell', 'RootWebArea', 'Iframe', 'paragraph', 'MenuListPopup', 'RubyBase', 'Ruby', 'Legend', 'rowgroup', 'strong', 'emphasis', 'superscript', 'subscript', 'DescriptionListDetail']);
const DROPPED = new Set(['InlineTextBox', 'LineBreak', 'ListMarker', 'RubyAnnotation']);
export const ACTIONABLE = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'option', 'treeitem', 'listbox', 'clickable', 'file', 'DateTime', 'Date', 'InputTime', 'ColorWell', 'DisclosureTriangle']);
const FLAGS = ['focused', 'disabled', 'required', 'readonly', 'selected', 'multiselectable', 'modal', 'busy'];

export function outline(nodes, { prefix = '', clickable = new Set(), session = null, frame = null, frames = new Map(), depth = 0, out = [] } = {}) {
  const byId = new Map(nodes.map(n => [n.nodeId, n]));
  const facts = new Map();
  const kidsOf = n => (n.childIds ?? []).map(id => byId.get(id)).filter(Boolean);

  // Bottom-up: does this subtree already hold something actionable, and its text.
  const learn = n => {
    const role = n.role?.value;
    let text = role === 'StaticText' ? squash(n.name?.value) : '';
    let busy = !n.ignored && ACTIONABLE.has(role);
    for (const k of kidsOf(n)) {
      const f = learn(k);
      busy ||= f.busy || clickable.has(k.backendDOMNodeId);
      if (f.text && text.length <= 120) text = text ? `${text} ${f.text}` : f.text;
    }
    const f = { busy, text };
    facts.set(n.nodeId, f);
    return f;
  };

  const walk = (n, level, covered) => {
    let role = n.role?.value ?? 'generic';
    if (DROPPED.has(role)) return;
    const props = Object.fromEntries((n.properties ?? []).map(p => [p.name, p.value?.value]));
    let name = squash(n.name?.value);
    const { busy, text } = facts.get(n.nodeId);

    if (role === 'StaticText') {
      if (n.ignored || !name || covered.includes(name)) return;
      out.push(entry(n, 'text', name, level, props));
      return;
    }
    const isPlain = n.ignored || PLAIN.has(role);
    if (isPlain && clickable.has(n.backendDOMNodeId) && !busy && text.length <= 120) {
      role = 'clickable';
      name = name || text;
    } else if (isPlain && !(props.focusable && name && role !== 'RootWebArea')) {
      for (const k of kidsOf(n)) walk(k, level, covered);
      frames.get(n.backendDOMNodeId)?.(level, out);
      return;
    }
    if (role === 'image' && !name) return;
    out.push(entry(n, role, name, level, props));
    const inner = name ? `${covered} ${name}` : covered;
    for (const k of kidsOf(n)) walk(k, level + 1, inner);
    frames.get(n.backendDOMNodeId)?.(level + 1, out);
  };

  const entry = (n, role, name, level, props) => {
    const actionable = ACTIONABLE.has(role) || Boolean(props.focusable && !['text', 'RootWebArea'].includes(role)) || props.editable === 'richtext';
    const id = `${prefix}e${n.backendDOMNodeId}`;
    const notes = FLAGS.filter(f => props[f] === true);
    if (props.checked !== undefined) notes.push(props.checked === 'true' || props.checked === true ? 'checked' : props.checked === 'mixed' ? 'partly checked' : 'unchecked');
    if (props.pressed === 'true' || props.pressed === true) notes.push('pressed');
    if (props.expanded !== undefined) notes.push(props.expanded ? 'expanded' : 'collapsed');
    if (props.invalid && props.invalid !== 'false') notes.push('invalid');
    if (role === 'heading' && props.level) notes.push(`h${props.level}`);
    const value = n.value?.value;
    return {
      key: id, role, name: clip(name, role === 'text' ? 500 : 200), level, actionable, notes, url: props.url,
      value: value !== undefined && value !== '' && String(value) !== name ? clip(squash(value), 200) : undefined,
      node: n.backendDOMNodeId, session, frame,
    };
  };

  const root = nodes.find(n => !n.parentId || !byId.has(n.parentId));
  if (root) { learn(root); walk(root, depth, ''); }
  return out;
}

export function line(e, links = false) {
  if (e.role === 'text') return `- ${JSON.stringify(e.name)}`;
  let s = `- ${e.role}`;
  if (e.name) s += ` ${JSON.stringify(e.name)}`;
  if (e.actionable) s += ` [${e.key}]`;
  if (e.notes.length) s += ` (${e.notes.join(', ')})`;
  if (e.value !== undefined) s += `: ${JSON.stringify(e.value)}`;
  if (links && e.url) s += ` -> ${e.url}`;
  return s;
}

export function render(entries, { interactive = false, links = false, maxChars = 20_000 } = {}) {
  const chosen = interactive ? entries.filter(e => e.actionable) : entries;
  const base = Math.min(...chosen.map(e => e.level), Infinity);
  const lines = [];
  let size = 0;
  for (const [i, e] of chosen.entries()) {
    const l = '  '.repeat(interactive ? 0 : Math.min(e.level - base, 12)) + line(e, links);
    size += l.length + 1;
    if (size > maxChars) {
      lines.push(`… ${chosen.length - i} more lines. Use find, or snapshot with target, to see them.`);
      break;
    }
    lines.push(l);
  }
  return lines.join('\n') || '(nothing visible)';
}

export function subtree(entries, key) {
  const at = entries.findIndex(e => e.key === key);
  if (at < 0) return [];
  let end = at + 1;
  while (end < entries.length && entries[end].level > entries[at].level) end++;
  return entries.slice(at, end);
}

// Entries that changed places: everything outside the longest run still in order.
// Swapping two neighbours can be told either way round, so tell it about the
// element that was acted on, if it has a new neighbour.
function movedOf(before, after, about) {
  const place = new Map(before.map((e, i) => [e.key, i]));
  const kept = after.filter(e => place.has(e.key));
  const tails = [], prev = [];
  kept.forEach((e, i) => {
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (place.get(kept[tails[mid]].key) < place.get(e.key)) lo = mid + 1; else hi = mid; }
    prev[i] = lo ? tails[lo - 1] : -1;
    tails[lo] = i;
  });
  const stay = new Set();
  for (let i = tails.at(-1) ?? -1; i >= 0; i = prev[i]) stay.add(i);
  const all = kept.map((e, i) => ({ e, after: kept[i - 1], stayed: stay.has(i) }));
  const moved = all.filter(m => !m.stayed && m.e.name);
  const lead = moved.length && all.find(m => m.e.key === about && m.e.name);
  if (!lead) return moved;
  const keys = new Set(kept.map(e => e.key)), old = before.filter(e => keys.has(e.key));
  if (old[old.findIndex(e => e.key === about) - 1]?.key === lead.after?.key) return moved;
  return moved.length === 1 ? [lead] : [lead, ...moved.filter(m => m !== lead)];
}

export function diff(before, after, { maxChars = 6000, about } = {}) {
  // Focus moves with every action. Report where it went, not each end of the move.
  const calm = e => line({ ...e, notes: e.notes.filter(n => n !== 'focused') });
  const focusOf = list => list.find(e => e.notes.includes('focused'));
  const old = new Map(before.map(e => [e.key, calm(e)]));
  const now = new Map(after.map(e => [e.key, calm(e)]));
  const added = after.filter(e => !old.has(e.key));
  const changed = after.filter(e => old.has(e.key) && old.get(e.key) !== now.get(e.key));
  const gone = before.filter(e => !now.has(e.key));
  const focus = focusOf(after);
  const parts = [];
  if (focus && focus.key !== focusOf(before)?.key && !added.includes(focus) && !changed.includes(focus)) parts.push(`Focus: ${calm(focus).slice(2)}`);
  if (changed.length) parts.push('Changed:', render(changed.map(e => ({ ...e, level: 0 })), { maxChars: maxChars / 3 }));
  if (added.length) parts.push('New:', render(added, { maxChars }));
  const moved = movedOf(before, after, about);
  if (moved.length) {
    const say = m => `${m.e.role} ${JSON.stringify(clip(m.e.name, 40))}${m.after?.name ? `, now after ${JSON.stringify(clip(m.after.name, 40))}` : ', now first'}`;
    parts.push(`Moved: ${moved.slice(0, 5).map(say).join('; ')}${moved.length > 5 ? `; and ${moved.length - 5} more` : ''}`);
  }
  if (gone.length) {
    const names = gone.filter(e => e.name).map(e => `${e.role} ${JSON.stringify(clip(e.name, 40))}`);
    parts.push(`Gone: ${names.slice(0, 8).join(', ')}${gone.length > 8 ? `, and ${gone.length - Math.min(8, names.length)} more` : ''}`);
  }
  return parts.join('\n');
}

const words = s => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
export function search(entries, query, limit = 15) {
  const want = words(query);
  if (!want.length) return [];
  return entries.map((e, i) => {
    const have = words(`${e.role} ${e.name} ${e.value ?? ''}`);
    let score = 0;
    for (const w of want) {
      if (have.includes(w)) score += 3;
      else if (have.some(h => h.startsWith(w) || (h.length > 3 && w.startsWith(h)))) score += 2;
      else if (w.length > 3 && have.some(h => h.includes(w))) score += 1;
    }
    if (score && e.actionable) score += 1;
    if (e.name.toLowerCase() === query.toLowerCase()) score += 5;
    return { e, i, score };
  }).filter(x => x.score > 1).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, limit).map(x => x.e);
}

export const isRef = t => /^(f\d+)?e\d+$/.test(t);

// 'button "Save"' or 'Save'. Exact names beat partial ones. With any, things that
// are not controls count too, but only when no control has the name.
export function byName(entries, target, any = false) {
  const m = /^(\w+)\s+["'](.*)["']$/s.exec(target.trim());
  const role = m?.[1].toLowerCase();
  const name = squash(m ? m[2] : target.replace(/^["']|["']$/g, '')).toLowerCase();
  if (!name) return [];
  const among = pool => {
    const exact = pool.filter(e => e.name.toLowerCase() === name);
    return exact.length ? exact : pool.filter(e => e.name.toLowerCase().includes(name));
  };
  const fits = entries.filter(e => !role || e.role.toLowerCase() === role);
  const controls = among(fits.filter(e => e.actionable));
  return controls.length || !any ? controls : among(fits.filter(e => !e.actionable));
}

// Marks entries whose role and name nobody else on the page shares.
export function markUnique(entries) {
  const seen = new Map();
  const id = e => `${e.role}\n${e.name}`;
  for (const e of entries) seen.set(id(e), (seen.get(id(e)) ?? 0) + 1);
  for (const e of entries) e.unique = Boolean(e.name) && seen.get(id(e)) === 1;
  return entries;
}
