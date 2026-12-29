// What the film needs besides the store's made-up apps: one more page of Harbor, and what the
// extension's own pages are told when they ask how things stand.
import { PAGES } from '../store/pages.mjs';

const row = (no, who, day, state, sum) => `<tr class="${state.toLowerCase()}"><td>${no}</td><td><b>${who}</b></td><td>${day}</td><td><i class="${state.toLowerCase()}">${state}</i></td><td>${sum}</td></tr>`;
export const INVOICES = PAGES['/login'].replace('<title>Log in', '<title>Invoices').replace(/<form[\s\S]*$/, `<main><div class="head"><h1>Invoices</h1><div class="pick"><span id="all" class="on">All</span><span id="paid">Paid</span><span id="overdue">Overdue</span></div></div>
  <table><tbody>${row('1042', 'Fern & Co', '12 Dec', 'Paid', '$240.00')}${row('1041', 'Oak Street Cafe', '9 Dec', 'Overdue', '$180.00')}${row('1040', 'Quay Rowing Club', '3 Dec', 'Paid', '$95.00')}${row('1039', 'Harlow Books', '28 Nov', 'Overdue', '$320.00')}${row('1038', 'Night Shift Radio', '21 Nov', 'Paid', '$60.00')}</tbody>
  <tfoot><tr><td colspan="4">Total</td><td id="sum">$895.00</td></tr></tfoot></table></main>`).replace('</style>', `
  main { padding: 26px 30px } .head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px } .pick { display: flex; gap: 4px; padding: 4px; border-radius: 10px; background: #e3e7f1 } .pick span { padding: 6px 14px; border-radius: 7px; font-size: 14px; font-weight: 600; color: #56607a } .pick .on { background: #fff; color: #1d2b50; box-shadow: 0 1px 3px #1d2b5030 }
  table { width: 100%; border-collapse: collapse; border-radius: 14px; overflow: hidden; background: #fff; box-shadow: 0 0 0 1px #dfe3ec } td { padding: 11px 18px; border-bottom: 1px solid #e8ebf2 } td:first-child { color: #7a8398 } td:last-child { text-align: right; font-variant-numeric: tabular-nums } td i { padding: 3px 10px; border-radius: 99px; font: 600 13px system-ui } td .paid { background: #dff3e6; color: #146c43 } td .overdue { background: #fde4dc; color: #a3340f } tfoot td { border: 0; font-size: 18px; font-weight: 700; color: #1b1f1d !important }
  @media (max-width: 520px) { main { padding: 20px 16px } .head { flex-wrap: wrap; gap: 12px } td { padding: 11px 10px } tbody td:first-child, td:nth-child(3) { display: none } }</style>`);

const agent = (name, color) => ({ id: name, name, color, connected: true, paused: false, tabs: [1] });
const state = more => ({ agreed: true, met: false, link: { connected: true }, asks: [], agents: [], settings: { askFor: [], confirm: true, sites: {} }, profile: '', recent: [], ...more });
// The first part of an address says which of these the page gets.
export const STATES = {
  fresh: state({ agreed: false }),
  agreed: state(),
  met: state({ met: true, agents: [agent('Claude Code', 'blue')] }),
  buy: state({ agents: [agent('Claude Code', 'blue')], asks: [{ id: 1, kind: 'commit', sessionId: 'Claude Code', agent: 'Claude Code', data: { kind: 'buy', label: 'Place order', host: 'birch.localhost:3000', total: '$43.20', tabId: 1 } }] }),
  help: state({ agents: [agent('Antigravity', 'green')], asks: [{ id: 2, kind: 'human', sessionId: 'Antigravity', agent: 'Antigravity', data: { message: 'Please log in to staging. I will test the invoices page after that.', tabId: 1 } }] }),
};
