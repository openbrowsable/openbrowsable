// Questions waiting for the user. The panel shows them and sends back answers.
const items = new Map();
let seq = 0;
let windowId = null;
let onChange = () => {};
export const listen = fn => { onChange = fn; };

export const pending = () =>
  [...items.values()].filter(i => !i.answered).map(({ id, kind, sessionId, agent, data }) => ({ id, kind, sessionId, agent, data }));

// Resolves with the answer, or null if the user has not replied within ms. The
// question then stays open, and asking again with the same key picks it back up.
export async function ask(key, kind, session, data, ms, signal) {
  let item = [...items.values()].find(i => i.key === key);
  if (!item) {
    item = { id: ++seq, key, kind, sessionId: session.id, agent: session.name, data, answered: false };
    item.promise = new Promise(r => { item.resolve = r; });
    items.set(item.id, item);
    onChange();
    showPanel();
  }
  const answer = await Promise.race([
    item.promise,
    new Promise(r => setTimeout(r, ms, null)),
    new Promise(r => signal?.addEventListener('abort', () => r(null), { once: true })),
  ]);
  if (answer) items.delete(item.id);
  return answer;
}

export const item = id => items.get(id);
export const known = key => [...items.values()].some(i => i.key === key);
// Has the user been handed this tab, and not said yet that they are done with it?
export const withUser = tabId => [...items.values()].some(i => i.kind === 'human' && !i.answered && i.data.tabId === tabId);

export function reply(id, answer) {
  const item = items.get(id);
  if (!item || item.answered) return;
  item.answered = true;
  item.resolve(answer);
  // Forget unclaimed answers so a stale "no" cannot block the agent for good.
  setTimeout(() => items.delete(id), 120_000);
  onChange();
  tidy();
}

// Closes questions of the same group that no longer fit what is on the page.
export function dropOthers(group, key) {
  for (const item of items.values()) if (item.key.startsWith(group) && item.key !== key) { item.resolve({ dismissed: true }); items.delete(item.id); }
  onChange();
  tidy();
}

export function dropSession(sessionId) {
  for (const item of items.values()) if (item.sessionId === sessionId) { item.resolve({ dismissed: true }); items.delete(item.id); }
  onChange();
  tidy();
}

// Closes the window once everything is answered. It is forgotten first, so a question
// that comes up at that moment gets a window of its own instead of being closed
// along with this one, which would count as a no.
function tidy() {
  setTimeout(() => {
    if (windowId == null || pending().length) return;
    const id = windowId;
    windowId = null;
    chrome.windows.remove(id).catch(() => {});
  }, 300);
}

async function showPanel() {
  if (windowId != null) {
    const ok = await chrome.windows.update(windowId, { focused: true }).catch(() => null);
    if (ok) return;
  }
  const win = await chrome.windows.create({ url: 'panel.html?window', type: 'popup', width: 440, height: 460, focused: true });
  windowId = win.id;
}

// Closing the window without choosing means no.
chrome.windows.onRemoved.addListener(id => {
  if (id !== windowId) return;
  windowId = null;
  for (const item of items.values()) if (!item.answered) reply(item.id, { dismissed: true });
});
