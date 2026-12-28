import { COLORS } from './src/util.js';

const $ = id => document.getElementById(id);

async function tell(type, data = {}) {
  const r = await chrome.runtime.sendMessage({ type, ...data });
  if (r?.error) throw new Error(r.error);
  return r?.value;
}

// Text from agents and pages only ever goes in as text nodes.
function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter(k => k != null));
  return node;
}

const CAPS = {
  read: ['wants to open and read', 'It will see the page as you do, including anything you are logged in to.'],
  act: ['wants to click and type on', 'It can do what you can do there, such as sending, buying or deleting.'],
  script: ['wants to run its own code on', 'Code can read everything on the page and send it to other sites.'],
  secrets: ['wants to type into a password field on', 'If you would rather do this yourself, choose No.'],
};
const DOES = { buy: 'wants to buy or book something on', send: 'wants to send or publish something on', delete: 'wants to delete something on', upload: 'wants to upload from your computer to' };
const RULES = { block: 'Blocked', read: 'Read only', act: 'Read and act' };
const shown = new Map();
// The window that opens by itself holds only the question.
const asking = location.search === '?window';
document.documentElement.classList.toggle('asking', asking);

function chip(name, color) {
  const node = el('span', { className: 'agent', textContent: name });
  node.style.background = `rgb(${COLORS[color] ?? COLORS.blue})`;
  // White is hard to read on the two light ones.
  node.style.color = color === 'orange' || color === 'yellow' ? '#17171a' : '#fff';
  return node;
}

function askCard(ask, color) {
  const buttons = [];
  const button = (label, answer, main) => {
    // Briefly disabled, so a keypress meant for another window cannot answer.
    const b = el('button', { textContent: label, className: main ? 'main' : '', disabled: true });
    b.onclick = () => { buttons.forEach(x => { x.disabled = true; }); tell('answer', { id: ask.id, answer: answer() }); };
    buttons.push(b);
    return b;
  };
  setTimeout(() => buttons.forEach(b => { b.disabled = false; }), 700);
  const agent = chip(ask.agent, color);
  if (ask.kind === 'site') {
    const [verb, risk] = CAPS[ask.data.cap];
    return el('div', { className: 'ask' },
      el('p', {}, agent, ` ${verb}`, el('span', { className: 'site', textContent: ask.data.host })),
      el('p', {}, el('small', { textContent: risk })),
      el('div', { className: 'row' },
        button('Allow for now', () => ({ allow: true }), true), button('Always allow', () => ({ allow: true, always: true })),
        button('No', () => ({ allow: false })), button('Block site', () => ({ allow: false, block: true }))));
  }
  if (ask.kind === 'tab') {
    const list = el('select', { ariaLabel: 'Tab to share' });
    tell('tabs').then(tabs => list.append(...tabs.map(t => el('option', { value: t.id, textContent: `${t.title} (${t.site})` }))));
    return el('div', { className: 'ask' },
      el('p', {}, agent, ' asks for one of your tabs:'), el('p', { textContent: ask.data.reason }), list,
      el('div', { className: 'row' }, button('Share this tab', () => ({ tabId: Number(list.value) || null }), true), button('No', () => ({ tabId: null }))));
  }
  if (ask.kind === 'commit') {
    const { kind, label, host, draft, total, tabId } = ask.data;
    return el('div', { className: 'ask' },
      el('p', {}, agent, ` ${DOES[kind]}`, el('span', { className: 'site', textContent: host })),
      kind === 'upload' ? null : el('p', {}, 'It will press ', el('b', { textContent: label }), total ? ` (total on the page: ${total})` : null),
      draft ? el('blockquote', { textContent: draft }) : null,
      el('div', { className: 'row' }, button('Yes, this once', () => ({ allow: true }), true), button('No', () => ({ allow: false })),
        el('button', { className: 'quiet', textContent: 'Show me the page', onclick: () => tell('show', { tabId }) })));
  }
  const note = el('input', { placeholder: 'Note for the agent (optional)', ariaLabel: 'Note for the agent' });
  return el('div', { className: 'ask' },
    el('p', {}, agent, ' needs you:'), el('p', { textContent: ask.data.message }), note,
    el('div', { className: 'row' }, button('Done', () => ({ done: true, note: note.value.trim() }), true), button('Not now', () => ({ done: false }))));
}

function agentRow(a) {
  const state = a.paused ? 'paused' : a.connected ? `${a.tabs.length} tab${a.tabs.length === 1 ? '' : 's'}` : 'finished';
  return el('div', { className: 'item' }, chip(a.name, a.color), el('span', {}, el('small', { textContent: state })),
    a.connected ? el('button', { className: 'quiet', textContent: a.paused ? 'Resume' : 'Pause', onclick: () => tell('pause', { id: a.id, paused: !a.paused }) }) : null,
    a.tabs.length ? el('button', { className: 'quiet', textContent: 'Close tabs', onclick: () => tell('closeTabs', { id: a.id }) }) : null);
}

function siteRow([host, rule]) {
  const caps = rule.caps ?? [];
  const extra = [caps.includes('script') && 'code', caps.includes('secrets') && 'passwords'].filter(Boolean);
  const base = caps.includes('act') ? RULES.act : caps.includes('read') ? RULES.read : null;
  const label = rule.block ? RULES.block : base ? [base, ...extra].join(', ') : `Always allowed: ${extra.join(', ')}`;
  return el('div', { className: 'item' }, el('span', {}, host, ' ', el('small', { textContent: label })),
    el('button', { className: 'quiet', textContent: 'Remove', ariaLabel: `Remove rule for ${host}`, onclick: () => tell('rule', { host, rule: null }) }));
}

const logRow = r => el('li', { className: r.ok ? '' : 'bad' },
  `${new Date(r.t).toLocaleTimeString()}  ${r.agent}: ${r.tool} ${r.detail}`, el('br'), el('small', { textContent: r.ok ? r.site : r.error }));

const fill = (id, rows, empty) => $(id).replaceChildren(...(rows.length ? rows : [el('p', { className: 'empty', textContent: empty })]));

async function draw() {
  const s = await tell('state');
  $('link').hidden = s.agreed && s.link.connected;
  if (s.link.refused) {
    $('link').replaceChildren(el('p', {}, 'This copy of OpenBrowsable cannot connect to your agents. It was not added from the Chrome Web Store.'),
      el('div', { className: 'row' }, el('button', { textContent: 'What to do', className: 'main', onclick: () => tell('welcome') })));
  } else if (!s.agreed) {
    $('link').replaceChildren(el('p', {}, 'OpenBrowsable is off. First read what agents can see and do here.'),
      el('div', { className: 'row' }, el('button', { textContent: 'Read and turn on', className: 'main', onclick: () => tell('welcome') })));
  } else if (!s.link.connected) {
    $('link').replaceChildren(el('p', {}, 'No agent has set up this browser yet. Add OpenBrowsable to your agent and start it. For Claude Code, run:'),
      el('pre', { textContent: 'claude mcp add --scope user openbrowsable npx openbrowsable@latest mcp' }),
      el('p', {}, 'For others, the command is npx with -y openbrowsable@latest mcp. This then connects by itself.'),
      // Not found is what it is before the first agent has started, so that is no error.
      s.link.error && !/not found/i.test(s.link.error) ? el('small', { textContent: s.link.error }) : '', el('div', { className: 'row' }, el('button', { textContent: 'Try again', className: 'main', onclick: () => tell('reconnect') })));
  }
  // Keep cards that are already on screen, so typing and focus survive.
  for (const [id, card] of shown) if (!s.asks.some(a => a.id === id)) { card.remove(); shown.delete(id); }
  for (const a of s.asks) if (!shown.has(a.id)) { const card = askCard(a, s.agents.find(x => x.id === a.sessionId)?.color); shown.set(a.id, card); $('asks').append(card); }
  fill('agents', s.agents.map(agentRow), 'No agent is connected. Ask one to open a page, and it shows up here.');
  $('pauseAll').hidden = !s.agents.some(a => a.connected && !a.paused);
  $('ask').checked = s.settings.askFor.includes('read');
  const name = $('profile').elements.name;
  if (document.activeElement !== name) name.value = s.profile;
  $('confirm').checked = s.settings.confirm;
  fill('sites', Object.entries(s.settings.sites).sort().map(siteRow), 'No rules yet.');
  $('recent').replaceChildren(...s.recent.map(logRow));
  document.querySelector('main').hidden = asking;
}

tell('reconnect');
$('pauseAll').onclick = () => tell('pauseAll');
$('ask').onchange = e => tell('askFor', { level: e.target.checked ? 'careful' : 'normal' });
$('profile').onsubmit = e => {
  e.preventDefault();
  document.activeElement.blur();
  tell('profile', { name: e.target.elements.name.value });
};
$('confirm').onchange = e => tell('confirm', { on: e.target.checked });
$('add').onsubmit = e => {
  e.preventDefault();
  const { host, rule } = Object.fromEntries(new FormData(e.target));
  const field = e.target.elements.host;
  tell('rule', { host, rule: rule === 'block' ? { block: true } : { caps: rule === 'act' ? ['act', 'read'] : ['read'] } })
    .then(() => e.target.reset(), err => { field.setCustomValidity(err.message); field.reportValidity(); });
};
$('add').elements.host.oninput = e => e.target.setCustomValidity('');
chrome.runtime.onMessage.addListener(m => { if (m.type === 'changed') draw(); });
draw();
