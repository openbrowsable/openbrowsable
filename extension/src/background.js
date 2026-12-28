import * as asks from './asks.js';
import * as bridge from './bridge.js';
import * as cdp from './cdp.js';
import * as policy from './policy.js';
import * as sessions from './sessions.js';
import { onLog, run } from './tools.js';
import { ToolError } from './util.js';

const recent = [];
const running = new Map(); // "session:call" -> AbortController
const ready = sessions.load();
let linkedAt = Infinity;

onLog(entry => {
  recent.push(entry);
  if (recent.length > 100) recent.shift();
  bridge.send({ type: 'audit', entry });
  refresh();
});

// ---- agents ----

async function onHost(m) {
  if (m.type === 'host') { linkedAt = Date.now(); refresh(); }
  await ready;
  if (m.type === 'session') {
    sessions.begin(m.session, m.client);
    chrome.storage.local.set({ met: true });
    refresh();
  } else if (m.type === 'session_end') {
    endSession(m.session);
  } else if (m.type === 'cancel') {
    running.get(`${m.session}:${m.id}`)?.abort();
  } else if (m.type === 'call') {
    const key = `${m.session}:${m.id}`;
    const stop = new AbortController();
    running.set(key, stop);
    const reply = body => bridge.send({ type: 'result', session: m.session, id: m.id, ...body });
    try {
      if (!(await policy.agreed())) {
        await showWelcome();
        throw new ToolError('The user has not turned OpenBrowsable on in this browser profile yet. Ask them to press "Turn it on" on the OpenBrowsable page that is open there, then call this again.');
      }
      const session = sessions.sessions.get(m.session);
      reply({ ok: true, result: await run({ session, signal: stop.signal }, m.tool, m.args ?? {}) });
    } catch (e) {
      if (!(e instanceof ToolError)) console.error(m.tool, e);
      reply({ ok: false, error: e.message });
    } finally {
      running.delete(key);
    }
  }
}

function abortCalls(sessionId) {
  for (const [key, stop] of running) if (key.startsWith(`${sessionId}:`)) stop.abort();
}

async function endSession(id) {
  const s = sessions.sessions.get(id);
  if (!s) return;
  s.connected = false;
  abortCalls(id);
  asks.dropSession(id);
  const tabs = await sessions.tabsOf(s);
  await Promise.all(tabs.map(t => cdp.detach(t.id)));
  // Tabs stay open for the user. A finished agent with none left is forgotten.
  if (!tabs.length) { sessions.sessions.delete(id); await policy.dropGrants(id); }
  await sessions.save();
  refresh();
}

async function onHostGone() {
  await ready;
  for (const s of [...sessions.sessions.values()]) if (s.connected) await endSession(s.id);
  refresh();
  // Come back quickly after a crash. The alarm covers a host that is not installed.
  if (Date.now() - linkedAt > 5000) setTimeout(link, 500);
}

const link = () => bridge.connect(onHost, onHostGone);
// The alarm looks for the host every 30 seconds, which is as often as Chrome allows. For ten
// minutes after the extension was added, the browser started or the panel was opened, look
// every two seconds, since someone may be setting it up.
let eager = 0, timer = null;
function linkSoon(ms = 10 * 60_000) {
  eager = Math.max(eager, Date.now() + ms);
  link();
  timer ??= setInterval(() => {
    if (bridge.status.connected || Date.now() > eager) { clearInterval(timer); timer = null; } else link();
  }, 2000);
}
chrome.alarms.create('link', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(link);
chrome.runtime.onStartup.addListener(() => linkSoon());
chrome.runtime.onInstalled.addListener(async () => { linkSoon(); if (!(await policy.agreed())) showWelcome(true); });
link();

let opening = null; // so that two agents at once do not open it twice
const showWelcome = front => (opening ??= openWelcome(front).finally(() => { opening = null; }));
async function openWelcome(front) {
  const url = chrome.runtime.getURL('welcome.html');
  const [open] = await chrome.tabs.query({ url });
  if (!open) await chrome.tabs.create({ url });
  else if (front) await PANEL.show({ tabId: open.id });
}

// ---- tabs ----

// Which tab the user was looking at, per window, so agents can put it back.
const front = new Map();
chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  front.set(windowId, { now: tabId, before: front.get(windowId)?.now });
});

// A tab opened by an agent's page belongs to the same agent. tab.openerTabId is
// no use here: for a background page it names whichever tab the user has open.
chrome.webNavigation.onCreatedNavigationTarget.addListener(({ sourceTabId, tabId }) => {
  const state = cdp.stateOf(sourceTabId);
  if (!state?.attached) return;
  const claim = (async () => {
    const [source, tab] = await Promise.all([chrome.tabs.get(sourceTabId), chrome.tabs.get(tabId)]);
    const s = sessions.ownerOf(source);
    if (!s) return;
    const win = await chrome.windows.get(tab.windowId);
    if (win.type === 'normal') await sessions.adopt(s, tab);
    else { s.extra.push(tab.id); await sessions.save(); }
    const seen = front.get(tab.windowId);
    if (tab.active && seen?.now === tabId && seen.before && seen.before !== sourceTabId) {
      await chrome.tabs.update(seen.before, { active: true });
    }
  })().catch(() => {});
  state.popups.push({ tabId, claim });
});

chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (change.groupId === undefined) return;
  await ready;
  // Dragged out of the group: let go of it at once.
  if (cdp.stateOf(tabId)?.attached && !sessions.ownerOf(tab)) await cdp.detach(tabId);
  refresh();
});

chrome.tabs.onRemoved.addListener(async tabId => {
  await ready;
  cdp.forget(tabId);
  for (const s of sessions.sessions.values()) s.extra = s.extra.filter(id => id !== tabId);
  sessions.save();
  refresh();
});

cdp.onUserCancel(async tabId => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  const s = tab && sessions.ownerOf(tab);
  if (s) setPaused(s, true);
});

function setPaused(s, paused) {
  s.paused = paused;
  if (paused) {
    abortCalls(s.id);
    sessions.tabsOf(s).then(tabs => tabs.forEach(t => cdp.detach(t.id)));
  }
  sessions.save();
  refresh();
}

// ---- panel ----

// The icon shows how many questions wait, or "!" while no agent can get in: it is not turned
// on yet, or this copy cannot connect.
async function refresh() {
  chrome.runtime.sendMessage({ type: 'changed' }).catch(() => {});
  const shut = !(await policy.agreed()) || bridge.status.refused, n = asks.pending().length;
  chrome.action.setBadgeText({ text: n ? String(n) : shut ? '!' : '' });
  chrome.action.setBadgeBackgroundColor({ color: '#c5221f' });
}
asks.listen(refresh);
refresh();

const PANEL = {
  async state() {
    const agents = await Promise.all([...sessions.sessions.values()].map(async s => ({
      id: s.id, name: s.name, color: s.color, connected: s.connected, paused: s.paused,
      tabs: (await sessions.tabsOf(s)).map(t => ({ id: t.id, title: t.title })),
    })));
    return { agreed: await policy.agreed(), met: !!(await chrome.storage.local.get('met')).met, link: bridge.status, profile: (await bridge.profile()).name, asks: asks.pending(), agents, settings: await policy.settings(), recent: recent.slice(-30).reverse() };
  },
  async tabs() {
    const all = await chrome.tabs.query({ windowType: 'normal' });
    return all.filter(t => policy.siteOf(t.url) && !sessions.ownerOf(t)).map(t => ({ id: t.id, title: t.title, site: policy.siteOf(t.url) }));
  },
  async answer({ id, answer }) {
    const item = asks.item(id);
    if (!item) return;
    if (item.kind === 'site') await policy.applyAnswer(item.sessionId, item.data, answer);
    asks.reply(id, answer);
  },
  async pause({ id, paused }) { const s = sessions.sessions.get(id); if (s) setPaused(s, paused); },
  async pauseAll() { for (const s of sessions.sessions.values()) setPaused(s, true); },
  async closeTabs({ id }) {
    const s = sessions.sessions.get(id);
    if (!s) return;
    await chrome.tabs.remove((await sessions.tabsOf(s)).map(t => t.id));
    if (!s.connected) { sessions.sessions.delete(id); await policy.dropGrants(id); await sessions.save(); }
  },
  async confirm({ on }) { await policy.saveSettings({ ...(await policy.settings()), confirm: Boolean(on) }); },
  async show({ tabId }) {
    const tab = await chrome.tabs.update(tabId, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  },
  async askFor({ level }) { await policy.saveSettings({ ...(await policy.settings()), askFor: policy.ASK[level] ?? policy.ASK.careful }); },
  async profile({ name }) { await bridge.nameProfile(name); },
  async rule({ host, rule }) {
    if (rule && !policy.siteKey(host)) throw new Error('Write a site like example.com');
    const s = await policy.settings();
    await policy.saveSettings({ ...s, sites: policy.withRule(s.sites, host, rule) });
  },
  async reconnect() { linkSoon(); },
  async welcome() { await showWelcome(true); },
  async agree() { await policy.agree(); refresh(); },
};

chrome.runtime.onMessage.addListener((m, sender, done) => {
  // Only our own pages may talk to us. There are no content scripts.
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(''))) return;
  if (!Object.hasOwn(PANEL, m.type)) return;
  ready.then(() => PANEL[m.type](m)).then(value => { done({ value }); if (m.type !== 'state' && m.type !== 'tabs') refresh(); }, e => done({ error: e.message }));
  return true;
});
