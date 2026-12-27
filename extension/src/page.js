// Reading a live page and finding things on it.
import { ToolError } from './util.js';
import { send, evaluate, callOn } from './cdp.js';
import { outline, isRef, byName, line, markUnique } from './outline.js';

async function clickables(s, session) {
  // Finds elements with click handlers that have no button or link role.
  const found = new Set();
  const snap = await send(s, 'DOMSnapshot.captureSnapshot', { computedStyles: [] }, session).catch(() => null);
  for (const doc of snap?.documents ?? []) {
    for (const i of doc.nodes.isClickable?.index ?? []) {
      const tag = snap.strings[doc.nodes.nodeName[i]];
      if (tag !== 'HTML' && tag !== 'BODY' && tag !== '#document') found.add(doc.nodes.backendNodeId[i]);
    }
  }
  return found;
}

export async function capture(s) {
  const clickable = new Map();
  // frame: the element that holds this frame, and the one that holds that, and so on.
  const readFrame = async (session, frameId, prefix, frame) => {
    if (!clickable.has(session)) clickable.set(session, await clickables(s, session));
    const { nodes } = await send(s, 'Accessibility.getFullAXTree', { frameId }, session);
    const frames = new Map();
    await Promise.all(nodes.filter(n => n.role?.value === 'Iframe' && n.backendDOMNodeId).map(async n => {
      const { node } = await send(s, 'DOM.describeNode', { backendNodeId: n.backendDOMNodeId }, session).catch(() => ({}));
      if (!node?.frameId) return;
      const [kidSession, kid] = [...s.kids].find(([, k]) => k.targetId === node.frameId) ?? [];
      const inner = await readFrame(kidSession ?? session, node.frameId, kid ? `f${kid.n}` : prefix, { node: n.backendDOMNodeId, session, frame }).catch(() => null);
      if (inner) frames.set(n.backendDOMNodeId, inner);
    }));
    return (depth, out) => outline(nodes, { prefix, clickable: clickable.get(session), session, frame, frames, depth, out });
  };
  const entries = [];
  (await readFrame(null, s.mainFrame, '', null))(0, entries);
  for (const e of markUnique(entries)) s.refs.set(e.key, e);
  return entries;
}

const attached = (s, e) => callOn(s, e, function () { return this.isConnected; }).catch(() => false);

export async function locate(s, target, any = false) {
  if (isRef(target)) {
    const e = s.refs.get(target);
    if (e && await attached(s, e)) return e;
    // Pages often redraw a list and replace its elements. Follow the ref to the
    // replacement only if nothing else shared its name before or does now, so a
    // ref to a removed row can never end up on its neighbour.
    if (e?.unique) {
      const again = (await capture(s)).filter(x => x.role === e.role && x.name === e.name && x.session === e.session);
      if (again.length === 1) return again[0];
    }
    throw new ToolError(`${target} is not on this page any more. Take a new snapshot, or name the element instead.`);
  }
  const hits = byName(await capture(s), target, any);
  if (hits.length === 1) return hits[0];
  if (!hits.length) throw new ToolError(`Nothing you can act on is called ${JSON.stringify(target)}. Try find or snapshot.`);
  throw new ToolError(`${hits.length} elements match ${JSON.stringify(target)}. Use a ref:\n${hits.slice(0, 8).map(e => `- ${e.role} ${JSON.stringify(e.name)} [${e.key}]`).join('\n')}`);
}

async function frameChain(s, session) {
  const chain = [];
  for (let at = session; at; at = s.kids.get(at)?.parent) {
    const kid = s.kids.get(at);
    if (!kid) throw new ToolError('That frame is gone. Take a new snapshot.');
    const { backendNodeId } = await send(s, 'DOM.getFrameOwner', { frameId: kid.targetId }, kid.parent);
    chain.unshift({ session: kid.parent, node: backendNodeId });
  }
  return chain;
}

// Where an element is, in CSS pixels of the visible page, scrolling to it first.
export async function boxOf(s, e, scroll = true) {
  try {
    const owners = await frameChain(s, e.session);
    if (scroll) for (const n of [...owners, e]) await send(s, 'DOM.scrollIntoViewIfNeeded', { backendNodeId: n.node }, n.session);
    let dx = 0, dy = 0;
    for (const o of owners) {
      const { model } = await send(s, 'DOM.getBoxModel', { backendNodeId: o.node }, o.session);
      dx += model.content[0];
      dy += model.content[1];
    }
    const { quads } = await send(s, 'DOM.getContentQuads', { backendNodeId: e.node }, e.session);
    const boxes = quads.map(q => {
      const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]];
      const x = Math.min(...xs), y = Math.min(...ys);
      return { x: x + dx, y: y + dy, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
    }).filter(b => b.width > 0 && b.height > 0);
    if (!boxes.length) throw new Error('no box');
    return boxes.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
  } catch (err) {
    if (err instanceof ToolError) throw err;
    if (/No node|not find node|does not belong/i.test(err.message)) throw new ToolError(`${e.key} is not on the page any more. Take a new snapshot.`);
    throw new ToolError(`${line(e)} is not visible, so it has no position on the page.`, `${e.key} is not visible.`);
  }
}

// Asks the page what is really at the element's centre. A page cannot see what lies over
// the frame it is in, so then the page around it is asked about the same spot.
export async function whatCovers(s, e) {
  let at = await callOn(s, e, hitTest, null);
  for (let f = e.frame; f && at && !at.cover; f = f.frame) at = await callOn(s, f, hitTest, at);
  return at?.cover ?? null;
}

// Runs in the page. inside: a spot in the frame that this element holds.
function hitTest(inside) {
  const el = this.nodeType === 1 ? this : this.parentElement;
  let x, y;
  if (inside) {
    const r = el.getBoundingClientRect(), css = getComputedStyle(el), scale = r.width / el.offsetWidth || 1;
    x = r.left + (el.clientLeft + parseFloat(css.paddingLeft) + inside.x) * scale;
    y = r.top + (el.clientTop + parseFloat(css.paddingTop) + inside.y) * scale;
  } else {
    const r = [...el.getClientRects()].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (!r) return null;
    x = r.left + r.width / 2;
    y = r.top + r.height / 2;
  }
  // Ask the element's own root first: a closed shadow root only answers from inside.
  const hit = el.getRootNode().elementFromPoint(x, y) ?? el.ownerDocument.elementFromPoint(x, y);
  const within = (a, b) => { for (let n = a; n; n = n.parentNode ?? n.host) if (n === b) return true; return false; };
  if (!hit || within(hit, el) || within(el, hit)) return { x, y };
  if (el.labels && [...el.labels].some(l => l.contains(hit))) return { x, y };
  const text = (hit.innerText || hit.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  return { x, y, cover: `<${hit.tagName.toLowerCase()}${hit.id ? ` id="${hit.id}"` : ''}>${text ? ` "${text}"` : ''}` };
}

export async function view(s) {
  const { cssVisualViewport: v } = await send(s, 'Page.getLayoutMetrics');
  // Screenshots are scaled down to this, and click coordinates scaled back up.
  return { width: v.clientWidth, height: v.clientHeight, x: v.pageX, y: v.pageY, scale: Math.min(1, 1400 / v.clientWidth, 1400 / v.clientHeight) };
}

export const pageInfo = async s => ({
  url: await evaluate(s, 'location.href'), title: await evaluate(s, 'document.title'),
});
