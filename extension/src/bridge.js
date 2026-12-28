import { squash } from './util.js';

// The link to the native host. An open native port also keeps this worker alive.
const HOST = 'com.openbrowsable.host';
// Goes up when this and the server on the computer would no longer understand each other.
// The same number is in host/protocol.mjs.
export const PROTOCOL = 1;
let port = null;
const parts = new Map();
// refused: the helper is there, but only lets in the id of the store's copy.
export const status = { connected: false, error: null, refused: false };

export function connect(onMessage, onClose) {
  if (port) return;
  const mine = chrome.runtime.connectNative(HOST);
  port = mine;
  mine.onMessage.addListener(m => {
    if (m.type === 'chunk') {
      const got = parts.get(m.id) ?? [];
      got[m.i] = m.data;
      parts.set(m.id, got);
      if (m.i < m.n - 1) return;
      parts.delete(m.id);
      m = JSON.parse(got.join(''));
    }
    if (m.type === 'host') {
      status.connected = true;
      status.error = null;
      status.refused = false;
      introduce();
    }
    onMessage(m);
  });
  mine.onDisconnect.addListener(() => {
    status.error = chrome.runtime.lastError?.message ?? 'The host stopped.';
    status.refused = /forbidden/i.test(status.error);
    status.connected = false;
    port = null;
    parts.clear();
    onClose();
  });
}

export function send(message) {
  try { port?.postMessage(message); } catch { /* closing */ }
}

// Chrome does not tell extensions what a profile is called, so the user names it. The
// key stays the same when Chrome restarts, so an agent finds the same profile again.
let mine = null;
export const profile = () => (mine ??= chrome.storage.local.get('profile').then(async ({ profile: p }) => {
  if (p?.key) return p;
  const made = { key: crypto.randomUUID(), name: '' };
  await chrome.storage.local.set({ profile: made });
  return made;
}));

export async function nameProfile(name) {
  const p = { ...(await profile()), name: squash(String(name ?? '')).slice(0, 40) };
  mine = Promise.resolve(p);
  await chrome.storage.local.set({ profile: p });
  await introduce();
}

async function introduce() {
  const { key, name } = await profile();
  send({ type: 'hello', browser: { protocol: PROTOCOL, name: browserName(), version: chrome.runtime.getManifest().version, key, profile: name } });
}

function browserName() {
  const brands = navigator.userAgentData?.brands ?? [];
  const named = brands.find(b => !/Not.?A.?Brand|^Chromium$/i.test(b.brand));
  return (named ?? brands.find(b => b.brand === 'Chromium'))?.brand ?? 'Chromium';
}
