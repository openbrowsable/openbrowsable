// One session per agent. A tab belongs to an agent while it sits in that agent's
// tab group, so dragging a tab in shares it and dragging it out takes it back. Chrome
// keeps a group inside one window, so an agent has one per window it has tabs in.
// Only pop-up windows, which cannot have groups, go on the extra list.
import { withUser } from './asks.js';
import { COLORS, ToolError, clip, lanes, squash } from './util.js';

const NAMES = Object.keys(COLORS);
export const sessions = new Map();
const inLane = lanes();

export async function load() {
  const { sessions: saved = [] } = await chrome.storage.session.get('sessions');
  for (const s of saved) sessions.set(s.id, { ...s, connected: false });
}
export function save() {
  return chrome.storage.session.set({ sessions: [...sessions.values()] });
}

// What an agent is called on its tabs, its chip, its questions and in the panel. They
// introduce themselves with names like "antigravity-client".
const KNOWN = { 'claude-code': 'Claude Code', antigravity: 'Antigravity', codex: 'Codex', 'gemini-cli': 'Gemini CLI' };
export function nameOf(client) {
  const said = squash(String(client?.name ?? '').replace(/\p{C}/gu, ' ')).replace(/(?:-mcp)?-client$/i, '');
  return clip(KNOWN[said.toLowerCase()] ?? said, 30) || 'agent';
}

export function begin(id, client) {
  let s = sessions.get(id);
  if (!s) {
    const base = nameOf(client);
    const names = new Set([...sessions.values()].map(x => x.name));
    let name = base;
    for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
    const used = new Set([...sessions.values()].map(x => x.color));
    s = { id, name, color: NAMES.find(c => !used.has(c)) ?? NAMES[sessions.size % NAMES.length], groups: [], extra: [], lastTab: null, paused: false };
    sessions.set(id, s);
  }
  s.connected = true;
  save();
  return s;
}

export const owns = (s, tab) =>
  s.groups.includes(tab.groupId) || s.extra.includes(tab.id);

const liveGroups = async s => (await Promise.all(s.groups.map(id => chrome.tabGroups.get(id).catch(() => null)))).filter(Boolean);

export const ownerOf = tab => [...sessions.values()].find(s => owns(s, tab));

export async function tabsOf(s) {
  return (await chrome.tabs.query({})).filter(t => owns(s, t));
}

export async function ownedTab(s, tabId, { waiting = false } = {}) {
  const id = tabId ?? s.lastTab;
  if (id == null) throw new ToolError('You have no tab yet. Call tabs {action:"open", url} first.');
  const tab = await chrome.tabs.get(id).catch(() => null);
  if (!tab) throw new ToolError(`Tab ${id} is closed. Call tabs {action:"list"} to see yours.`);
  if (!owns(s, tab)) throw new ToolError(`Tab ${id} is not shared with you. Use tabs {action:"request"} to ask the user for it.`);
  if (!waiting && withUser(id)) throw new ToolError(`The user is still busy in tab ${id}, because you asked them for help there. Leave it alone and call ask_human again with the same message to wait for them.`);
  if (s.lastTab !== id) { s.lastTab = id; save(); }
  return tab;
}

// Adds a tab to the agent's group in that window, making the group if there is none.
export function adopt(s, tab) {
  return inLane(s.id, async () => {
    const live = await liveGroups(s), here = live.find(g => g.windowId === tab.windowId);
    s.groups = live.map(g => g.id);
    if (here) await chrome.tabs.group({ groupId: here.id, tabIds: [tab.id] });
    else {
      const id = await chrome.tabs.group({ tabIds: [tab.id], createProperties: { windowId: tab.windowId } });
      s.groups.push(id);
      await chrome.tabGroups.update(id, { title: s.name, color: s.color });
    }
    await save();
  });
}

export async function openTab(s) {
  const wins = await chrome.windows.getAll({ windowTypes: ['normal'] });
  const [group] = await liveGroups(s);
  const home = wins.find(w => w.id === group?.windowId) ?? wins.find(w => w.focused) ?? wins[0];
  const tab = home
    ? await chrome.tabs.create({ windowId: home.id, url: 'about:blank', active: false })
    : (await chrome.windows.create({ url: 'about:blank', focused: false })).tabs[0];
  await adopt(s, tab);
  s.lastTab = tab.id;
  await save();
  return chrome.tabs.get(tab.id);
}
