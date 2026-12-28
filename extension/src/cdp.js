// Debugger connection per tab, plus what we remember from its events.
import { ToolError, sleep } from './util.js';

const tabs = new Map();
const IDLE = 3 * 60_000;
const KEEP = 300;
let onCancelled = () => {};
export const onUserCancel = fn => { onCancelled = fn; };
// What presence.js needs to know about a tab: a new page, about to let go, and let go.
export const hooks = { newPage() {}, async leaving() {}, lost() {} };

const fresh = tabId => ({
  tabId, attached: false, attaching: null, mainFrame: null, pageUrl: 'about:blank',
  kids: new Map(), kidNumbers: new Map(), // out-of-process iframes
  console: [], net: new Map(), loading: false, navs: 0,
  dialog: null, dialogWaiters: new Set(), chooser: null, frame: null,
  refs: new Map(), last: null, popups: [], viewport: null, recording: null, idle: null, show: null, color: null, approved: null, leaving: null,
});
export const stateOf = tabId => tabs.get(tabId);

// Chrome lets no extension work on some pages: its store, and whatever the people who manage a
// browser have closed.
export class ShutError extends ToolError {
  constructor() {
    super('Chrome lets no extension read or use this page. That goes for the Chrome Web Store with its developer dashboard, and for sites closed by whoever manages this browser. Do not look for a way around it. Ask the user to do this part themselves, and go on in another tab with tabs {action:"open", url}.');
  }
}
const STORE = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore|microsoftedge\.microsoft\.com\/addons)(?![\w.-])/;

// Chrome's errors, in words an agent can act on.
async function explain(e, tabId) {
  let said = e.message;
  try { said = JSON.parse(said).message ?? said; } catch { /* it was plain text */ }
  if (/cannot be scripted|^Not allowed$/i.test(said)) return new ShutError();
  // This is all Chrome says when a tab moves to such a page. Attaching again would tell for
  // sure, but it says the same after the user has pressed Cancel, so the address has to do.
  if (/detached|not attached/i.test(said)) {
    // After a redirect, the tab has its new address only when the page arrives.
    for (const begin = Date.now(); ;) {
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (STORE.test(tab?.pendingUrl) || STORE.test(tab?.url)) return new ShutError();
      if (!tab || Date.now() - begin > (tab.pendingUrl ? 10_000 : 300)) break;
      await sleep(100);
    }
  }
  return said === e.message ? e : new Error(said);
}

export async function send(s, method, params = {}, sessionId) {
  try {
    return await chrome.debugger.sendCommand(sessionId ? { tabId: s.tabId, sessionId } : { tabId: s.tabId }, method, params);
  } catch (e) { throw await explain(e, s.tabId); }
}

export async function attach(tabId) {
  let s = tabs.get(tabId);
  if (!s) tabs.set(tabId, s = fresh(tabId));
  clearTimeout(s.idle);
  s.idle = setTimeout(() => detach(tabId), IDLE);
  await s.leaving;
  if (s.attached) return s;
  s.attaching ??= (async () => {
    try {
      await chrome.debugger.attach({ tabId }, '1.3');
    } catch (error) {
      const e = await explain(error, tabId);
      if (e instanceof ToolError) throw e;
      throw new ToolError(/already attached/i.test(e.message)
        ? 'Another extension is already controlling this tab.' : `Cannot control this tab: ${e.message}`);
    }
    s.attached = true;
    s.kids.clear();
    await setup(s);
    const { frame } = (await send(s, 'Page.getFrameTree')).frameTree;
    s.mainFrame = frame.id;
    s.pageUrl = frame.url;
    await send(s, 'Emulation.setFocusEmulationEnabled', { enabled: true });
    if (s.viewport) await send(s, 'Emulation.setDeviceMetricsOverride', s.viewport);
  })().finally(() => { s.attaching = null; });
  await s.attaching;
  return s;
}

async function setup(s, sessionId) {
  await Promise.all(['Page.enable', 'DOM.enable', 'Runtime.enable', 'Network.enable', 'Log.enable']
    .map(m => send(s, m, {}, sessionId)));
  await send(s, 'Target.setAutoAttach', {
    autoAttach: true, waitForDebuggerOnStart: false, flatten: true, filter: [{ type: 'iframe', exclude: false }],
  }, sessionId);
}

export async function detach(tabId) {
  const s = tabs.get(tabId);
  if (!s?.attached) return;
  s.attached = false;
  clearTimeout(s.idle);
  s.leaving = hooks.leaving(s).catch(() => {}).then(() => chrome.debugger.detach({ tabId })).catch(() => {}).finally(() => { s.leaving = null; });
  await s.leaving;
}

export function forget(tabId) {
  const s = tabs.get(tabId);
  if (!s) return;
  clearTimeout(s.idle);
  hooks.lost(s);
  tabs.delete(tabId);
}

// Records keep the page they came from, so they are only shown to an agent that
// may read that page.
const remember = (s, item) => { s.console.push({ ...item, page: s.pageUrl }); if (s.console.length > KEEP) s.console.shift(); };
function argText(a) {
  if (a.value !== undefined) return typeof a.value === 'string' ? a.value : JSON.stringify(a.value);
  const p = a.subtype === 'error' ? null : a.preview;
  if (!p?.properties?.length) return a.description ?? a.unserializableValue ?? a.type;
  const list = p.subtype === 'array';
  const inside = p.properties.map(x => (list ? '' : `${x.name}: `) + (x.type === 'string' ? JSON.stringify(x.value) : x.value ?? x.type));
  if (p.overflow) inside.push('…');
  return list ? `[${inside.join(', ')}]` : `{${inside.join(', ')}}`;
}

const EVENTS = {
  'Target.attachedToTarget'(s, p, from) {
    const targetId = p.targetInfo.targetId;
    if (!s.kidNumbers.has(targetId)) s.kidNumbers.set(targetId, s.kidNumbers.size + 1);
    s.kids.set(p.sessionId, { targetId, parent: from, n: s.kidNumbers.get(targetId) });
    setup(s, p.sessionId).catch(() => {});
  },
  'Page.screencastFrame'(s, p, from) {
    if (from) return;
    s.frame?.(p.data);
    // Without a word back, Chrome stops after the first few.
    send(s, 'Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
  },
  'Target.detachedFromTarget'(s, p) { s.kids.delete(p.sessionId); },
  'Runtime.consoleAPICalled'(s, p) {
    remember(s, { level: p.type, text: p.args.map(argText).join(' ') });
  },
  'Runtime.exceptionThrown'(s, { exceptionDetails: d }) {
    remember(s, { level: 'error', text: `Uncaught ${d.exception?.description ?? d.text}` });
  },
  'Log.entryAdded'(s, { entry }) {
    remember(s, { level: entry.level, text: `${entry.text}${entry.url ? ` (${entry.url})` : ''}` });
  },
  'Network.requestWillBeSent'(s, p, from) {
    s.net.set(p.requestId, { id: p.requestId, from, method: p.request.method, url: p.request.url, type: p.type, status: null, start: Date.now(), done: false, page: s.pageUrl });
    if (s.net.size > KEEP) s.net.delete(s.net.keys().next().value);
  },
  'Network.responseReceived'(s, p) { const r = s.net.get(p.requestId); if (r) r.status = p.response.status; },
  'Network.loadingFinished'(s, p) { const r = s.net.get(p.requestId); if (r) r.done = true; },
  'Network.loadingFailed'(s, p) { const r = s.net.get(p.requestId); if (r) { r.done = true; r.failed = p.errorText; } },
  'Page.frameNavigated'(s, p, from) {
    if (from || p.frame.parentId) return;
    s.mainFrame = p.frame.id;
    s.pageUrl = p.frame.url;
    s.navs++;
    s.refs.clear();
    s.last = null;
    hooks.newPage(s);
  },
  'Page.frameStartedLoading'(s, p, from) { if (!from && p.frameId === s.mainFrame) s.loading = true; },
  'Page.frameStoppedLoading'(s, p, from) { if (!from && p.frameId === s.mainFrame) s.loading = false; },
  'Page.javascriptDialogOpening'(s, p) {
    s.dialog = { type: p.type, message: p.message, url: p.url };
    for (const wake of s.dialogWaiters) wake();
  },
  'Page.javascriptDialogClosed'(s) { s.dialog = null; },
  'Page.fileChooserOpened'(s, p, from) { s.chooser = { backendNodeId: p.backendNodeId, from }; },
};

chrome.debugger.onEvent.addListener((source, method, params) => {
  const s = tabs.get(source.tabId);
  if (s) EVENTS[method]?.(s, params, source.sessionId ?? null);
});

chrome.debugger.onDetach.addListener((source, reason) => {
  const s = tabs.get(source.tabId);
  if (!s) return;
  s.attached = false;
  s.dialog = null;
  s.kids.clear();
  hooks.lost(s);
  // Pressing Cancel on Chrome's own banner is the user saying stop.
  if (reason === 'canceled_by_user') onCancelled(source.tabId);
});

export const dialogText = d => `A ${d.type} dialog is open${d.message ? `: ${JSON.stringify(d.message)}` : ''}. Answer it with the dialog tool.`;

// A page blocked by a dialog never answers, so stop waiting as soon as one opens.
export async function untilDialog(s, work, ms = 30_000) {
  if (s.dialog) return { dialog: s.dialog };
  let wake, timer;
  const dialog = new Promise(r => { wake = () => r({ dialog: s.dialog }); s.dialogWaiters.add(wake); });
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new ToolError('The page did not respond in time.')), ms); });
  work.catch(() => {});
  try {
    return await Promise.race([work.then(value => ({ value })), dialog, late]);
  } finally {
    clearTimeout(timer);
    s.dialogWaiters.delete(wake);
  }
}

// Wait for the page to finish reacting: no navigation in progress and no new
// requests running. Requests from before the action are ignored, so long polling
// does not hold this up.
export async function settle(s, since, { quiet = 200, max = 3000, loadMax = 15_000 } = {}) {
  const begin = Date.now();
  let calmFrom = Date.now();
  while (!s.dialog) {
    await sleep(50);
    const now = Date.now();
    const busy = [...s.net.values()].some(r => !r.done && r.start >= since && ['Fetch', 'XHR', 'Script'].includes(r.type));
    if (s.loading || busy) calmFrom = now;
    if (now - calmFrom >= quiet || now - begin > (s.loading ? loadMax : max)) return;
  }
}

export async function evaluate(s, expression, sessionId) {
  const r = await send(s, 'Runtime.evaluate', { expression, returnByValue: true }, sessionId);
  return r.result?.value;
}

export async function callOn(s, ref, fn, ...args) {
  const { object } = await send(s, 'DOM.resolveNode', { backendNodeId: ref.node }, ref.session);
  const r = await send(s, 'Runtime.callFunctionOn', {
    objectId: object.objectId, functionDeclaration: fn.toString(),
    arguments: args.map(value => ({ value })), returnByValue: true, awaitPromise: true, userGesture: true,
  }, ref.session);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}
