// What each agent may do on each site. Checked here, in the browser, so nothing
// an agent is told by a web page can talk its way past it.
//   read    see the page            act      click, type, upload
//   script  run its own JavaScript  secrets  type into password fields
import { ToolError } from './util.js';

const IMPLIES = { act: ['read'] };
const WAIT = 50_000;
// What to ask about, once per agent and site. An agent was told to use the browser, so
// opening and using a site needs no second yes, unless the user wants to be careful.
// "nothing" is not offered in the panel. It is for tests, where nobody is there to answer.
export const ASK = { careful: ['read', 'act', 'script', 'secrets'], normal: ['script', 'secrets'], nothing: [] };
// confirm: ask before every purchase and message, whatever the other rules say.
export const DEFAULTS = { askFor: ASK.normal, confirm: true, sites: {} };

export const expand = caps => [...new Set(caps.flatMap(c => [c, ...(IMPLIES[c] ?? [])]))];

export function siteOf(url) {
  if (!url || url === 'about:blank' || url === 'about:srcdoc') return '';
  let u;
  try { u = new URL(url); } catch { return null; }
  return u.protocol === 'http:' || u.protocol === 'https:' ? u.host : null;
}

const bare = host => host.replace(/\.(?=:\d+$|$)/, '').replace(/^www\./, '');
const readsOnly = caps => caps.includes('read') && !caps.includes('act');

// How a site is written in a rule: "https://www.Shop.com/cart" is shop.com. Null if it is no site.
export function siteKey(text) {
  const [, wild, rest] = /^(\*\.)?(.*)$/.exec(String(text).trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, ''));
  let host;
  try { host = new URL(`https://${rest}`).host.replace(/:80$/, ''); } catch { return null; }
  return !host || host.includes('*') ? null : wild ? wild + host : bare(host);
}

// Sets or, without a rule, removes what is said about a site, however it was written before.
export function withRule(sites, host, rule) {
  const key = siteKey(host) ?? host, old = new Set([host, key, `www.${key}`]);
  const rest = Object.fromEntries(Object.entries(sites).filter(([k]) => !old.has(k)));
  return rule ? { ...rest, [key]: rule } : rest;
}

// Most specific rule wins: the host itself, then *.parent, then *.grandparent.
// What a rule forbids goes for everything under the site and for every port, since
// blocking bank.com is meant to block login.bank.com too. What it allows does not.
export function ruleFor(sites, host) {
  const rule = name => (Object.hasOwn(sites, name) ? sites[name] : null);
  const limit = name => { const r = rule(name) ?? rule(`www.${name}`); return r?.block ? r : readsOnly(r?.caps ?? []) ? { caps: [], noAct: true } : null; };
  const name = bare(host), anyPort = name.replace(/:\d+$/, '');
  const same = rule(host) ?? rule(name) ?? rule(`www.${name}`);
  if (same) return same;
  const parents = of => of.split('.').map((_, i, all) => all.slice(i).join('.'));
  for (const p of parents(name)) { const r = rule(`*.${p}`) ?? limit(p); if (r) return r; }
  if (anyPort !== name) for (const p of parents(anyPort)) { const r = limit(`*.${p}`) ?? limit(p); if (r) return r; }
  return null;
}

export function decide(settings, granted, host, cap) {
  const rule = ruleFor(settings.sites, host);
  if (rule?.block) return 'block';
  const caps = expand(rule?.caps ?? []);
  const readOnly = rule?.noAct || readsOnly(caps);
  if (!settings.askFor.includes(cap) && !(cap === 'act' && readOnly)) return 'ok';
  if (caps.includes(cap)) return 'ok';
  if (expand(granted ?? []).includes(cap)) return 'ok';
  return 'ask';
}

export async function settings() {
  const { settings: s } = await chrome.storage.local.get('settings');
  return { ...DEFAULTS, ...s };
}
// Nothing is read or done for an agent before the user has been told what that means and has
// agreed, on the welcome page. Raise this when what is said there changes, to ask again.
const TERMS = 1;
export const agreed = async () => (await chrome.storage.local.get('agreed')).agreed?.terms === TERMS;
export const agree = () => chrome.storage.local.set({ agreed: { terms: TERMS, at: Date.now() } });

export const saveSettings = s => chrome.storage.local.set({ settings: s });

const grantKey = id => `grants:${id}`;
export async function grants(sessionId) {
  return (await chrome.storage.session.get(grantKey(sessionId)))[grantKey(sessionId)] ?? {};
}
export const dropGrants = sessionId => chrome.storage.session.remove(grantKey(sessionId));

// A blank page has no site to ask about. It may also be a window that some site opened, and
// code in there would run as that site.
const NEEDS_SITE = ['script', 'secrets'];

export async function allowed(session, url, cap) {
  const host = siteOf(url);
  if (host === '') return !NEEDS_SITE.includes(cap);
  if (host === null) return false;
  return decide(await settings(), (await grants(session.id))[host], host, cap) === 'ok';
}

export async function require(session, url, cap, ask, signal) {
  const host = siteOf(url);
  if (host === '' && !NEEDS_SITE.includes(cap)) return;
  if (host === '') throw new ToolError(cap === 'script' ? 'Code cannot run on a blank page. Open a site first.' : 'Passwords cannot be typed on a blank page. Hand it to the user with ask_human.');
  if (host === null) throw new ToolError(`Only http and https pages can be used, not ${String(url).split(':')[0]}: pages.`);
  const verdict = decide(await settings(), (await grants(session.id))[host], host, cap);
  if (verdict === 'ok') return;
  if (verdict === 'block') throw new ToolError(`The user has blocked ${host}. Do not try another way around this.`);
  const answer = await ask(`site|${session.id}|${host}|${cap}`, 'site', session, { host, cap }, WAIT, signal);
  if (!answer) throw new ToolError(`Waiting for the user to approve "${cap}" on ${host} in the OpenBrowsable window. Tell them, then call this again.`);
  if (!answer.allow) throw new ToolError(`The user said no to "${cap}" on ${host}. Ask them how to go on.`);
}

// Applied when the user answers, whether or not a call is still waiting.
export async function applyAnswer(sessionId, { host, cap }, answer) {
  if (answer.always || answer.block) {
    const s = await settings();
    const key = siteKey(host), old = (s.sites[host] ?? s.sites[key] ?? s.sites[`www.${key}`])?.caps ?? [];
    s.sites = withRule(s.sites, host, answer.block ? { block: true } : { caps: expand([...old, cap]) });
    await saveSettings(s);
  } else if (answer.allow) {
    const g = await grants(sessionId);
    g[host] = expand([...(g[host] ?? []), cap]);
    await chrome.storage.session.set({ [grantKey(sessionId)]: g });
  }
}
