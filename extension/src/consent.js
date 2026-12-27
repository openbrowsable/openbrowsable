// Buying, sending and deleting are the user's call, every single time. Right before something
// is pressed, this looks at what is really there, whatever the agent said about it,
// and asks the user if it would buy, book, send, publish or delete something.
//
// It goes by what the page's buttons say. A shop that hides a purchase behind a button
// called "Next" gets past it, so it is a safety net and not a wall.
import { ToolError, clip, squash } from './util.js';
import { callOn, evaluate, send } from './cdp.js';
import { capture, view } from './page.js';
import { ask, dropOthers } from './asks.js';
import * as policy from './policy.js';

const WAIT = 50_000;
const words = list => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, 'iu');
const first = list => new RegExp(`^[^\\p{L}\\p{N}]*(?:${list})(?![\\p{L}\\p{N}])`, 'iu');
const PRICE = '(?:[$€£₹¥]|usd|eur|inr|gbp|rs\\.?)\\s?\\d';

// What people ask others for without buying it. Any other "Request ..." is taken for a
// booking, since ride apps put the name of the ride there.
const FAVOUR = '(?:an? |the |your |more |my )?(?:\\p{L}+ )?(?:tour|quote|call|callback|demo|access|info|information|details|review|changes|feedback|invite|invitation|refund|return|permission|support|help|data|copy|report|transcript|approval|leave|time off)';
// Never a purchase or a message, whatever else the label says.
const HARMLESS = [
  first("cancel|don.?t|do not|no|not now|undo|edit|change|view|see|show|track|remove|back(?! (?:this|the|our) (?:project|campaign|creator|idea))|close|clear|save|manage|how|about|learn|why|add to|copy|print|download|filter|sort|search|continue shopping"),
  words('(?:(?:re)?send|request) (?:me )?(?:an? |the )?(?:new )?(?:code|otp|pin|verification.*|link)'),
];
// Asked about before anything else is looked at, since "Close" is harmless and "Close account" is not.
const DELETE = [
  first('(?:(?:yes|ok|okay|confirm|permanently|i understand)[,:]? (?:and )?)?(?:delete|erase|destroy|wipe)|empty (?:the )?(?:trash|bin|recycle bin)|(?:permanently )?remove (?:permanently|forever|(?:\\p{L}+ )?(?:account|user|member))|(?:close|deactivate|terminate) (?:my |your |this |the )?account'),
  first('löschen|supprimer|eliminar|borrar|excluir|apagar|elimina|verwijderen'), words('(?:konto|endgültig|nachricht|datei|eintrag) löschen'),
  /^(?:削除|删除|刪除|삭제|हटाएं)/u,
];
const BUY = [
  first('subscribe|pledge|renew|top up|recharge|add (?:funds|money)|back (?:this|the|our) (?:project|campaign|creator|idea)'),
  words('(?:swipe|slide|drag|tap|press|hold|click) to (?:pay|buy|order|book|confirm|donate)'),
  first('buy|purchase|pay|donate|bid|book|reserve|rent now|checkout with|order(?: now)?$|sell|withdraw|transfer|deposit'),
  words('(?:place|submit|confirm|complete|finali[sz]e|authori[sz]e|make|send)(?: \\p{L}+){0,3} (?:order|purchase|payment|pay|booking|reservation|trade|bid|transfer|money|donation|ride|trip|pick-?up|appointment|tickets?)'),
  words('(?:pay|buy|purchase|order|book|reserve|subscribe|upgrade|checkout) (?:now|and|&|with|for)'),
  words('(?:start|begin)(?: \\p{L}+){0,3} (?:trial|subscription|membership|plan)|upgrade to'),
  first(`request (?!${FAVOUR}(?!\\p{L}))(?=\\p{L})\\p{L}+`),
  new RegExp(`^(?:confirm|submit|continue|complete|agree|proceed|start|order|get|join|unlock|upgrade|install|tip|support|contribute|sponsor)(?!\\p{L}).*${PRICE}`, 'iu'),
  words('(?:jetzt |zahlungspflichtig )?(?:kaufen|bestellen|bezahlen|buchen)|bestellung (?:aufgeben|abschließen)|acheter|payer|commander|passer (?:la )?commande|confirmer (?:la commande|le paiement|l.achat)|réserver|comprar|pagar|(?:realizar|hacer|confirmar|finalizar)(?: el| la| o| a)? (?:pedido|compra|pago|pagamento)|reservar|acquista|paga|ordina|prenota|conferma (?:ordine|acquisto)|kopen|betalen|bestelling plaatsen|boeken'),
  /खरीदें|भुगतान करें|ऑर्डर करें|購入する|購入を確定|注文を確定|注文する|支払う|予約を確定|购买|購買|支付|付款|提交订单|提交訂單|구매하기|결제하기|주문하기/u,
];
const SEND = [
  words('(?:swipe|slide|drag|tap|press|hold|click) to (?:send|publish|post)'),
  first('(?:re)?send|publish|tweet|schedule send|submit (?:\\p{L}+ ){0,2}(?:application|review|request|feedback|comment|answer|question|message|report|post|listing|ad)|(?:post|publish) (?!an? )(?:\\p{L}+ ){0,2}(?:now|job|review|comment|reply|listing|ad)|request|schedule (?:an? )?(?:tour|call|demo)'),
  words('(?:jetzt )?(?:senden|absenden|abschicken|veröffentlichen)|envoyer|publier|enviar|publicar|invia|pubblica|versturen|verzenden|publiceren'),
  /भेजें|送信する|投稿する|^送信$|发送|發送|发布|發佈|보내기|전송|게시하기/u,
];
// These often only open something. With text written nearby, they send it.
const WITH_DRAFT = first('reply|reply all|comment|add comment|post|share|invite|respond|answer|submit|done');
const PLAIN = first('confirm|submit|continue|finish|complete|ok|okay|yes|agree|accept|proceed|done|i understand');
const PAYS = first('confirm|submit|finish|complete|yes|agree|accept');
const CHAT = words('message|messages|reply|comment|chat|post|tweet|say something|write to|ask|nachricht|mensaje|mensagem|messaggio');
const NOT_CHAT = words('body|search|find|filter|subject');
const MEANS = { delete: words('delete|deleted|deleting|erase|permanently'), buy: words('place|pay|payment|purchase|buy|order|book|booking|charge|charged|transfer|subscribe'), send: words('send|post|publish|submit|share|invite') };
const DOES = { buy: 'buy or book something', send: 'send or publish something', delete: 'delete something' };

const says = (list, label) => list.some(re => re.test(label));

// "Save and publish" does two things. If the whole is not telling, each half is looked at.
const halves = label => label.split(/\s*[&+]\s*|\s+(?:and|then)\s+/iu);
const plainly = label => (says(DELETE, label) ? 'delete' : says(HARMLESS, label) ? null : says(BUY, label) ? 'buy' : says(SEND, label) ? 'send' : null);
const kindOf = label => [label, ...halves(label)].map(plainly).find(Boolean) ?? null;

// 'buy', 'send', 'delete' or null, from what is known about the thing about to be pressed.
export function intent({ labels = [], link = false, dialog = false, near = '', card = false, draft = '', field = '', how = 'click' }) {
  const all = labels.map(squash).filter(Boolean), short = all.filter(l => l.length <= 80);
  // A button that also holds its small print still starts with what it does.
  const known = short.length ? short : all.map(l => l.slice(0, 80));
  if (known.some(l => says(HARMLESS, l) && !kindOf(l))) return null;
  for (const label of known) {
    // An ordinary link opens a page. Only the plainest wording makes it more than that.
    if (link && !words('place (?:your |my )?order|pay now|confirm (?:order|payment|purchase|booking)').test(label) && !first('delete(?: (?:permanently|forever|this|it))?$').test(label)) continue;
    const kind = kindOf(label);
    if (kind) return kind;
    if (draft && [label, ...halves(label)].some(l => WITH_DRAFT.test(l))) return 'send';
    if (card && PAYS.test(label)) return 'buy';
    // "Yes" and "OK" mean what the small dialog around them says.
    if (dialog && near.length <= 400 && PLAIN.test(label)) for (const [kind, means] of Object.entries(MEANS)) if (means.test(near)) return kind;
  }
  if (field && !known.length && !NOT_CHAT.test(field) && (how === 'mod+enter' ? draft : CHAT.test(field))) return 'send';
  return null;
}

// Runs in the page, on the element that is about to get the click or the key.
function look(how, typed) {
  const up = n => n.parentElement ?? n.getRootNode().host ?? null;
  const clean = t => String(t ?? '').replace(/\s+/g, ' ').trim();
  const find = (n, css) => { for (; n; n = up(n)) if (n.matches(css)) return n; return null; };
  const root = n => n.getRootNode();
  const named = e => [e.getAttribute('aria-label'), (e.getAttribute('aria-labelledby') ?? '').split(/\s+/).map(id => (id && root(e).getElementById?.(id)?.textContent) || '').join(' '),
    /^(submit|button|image)$/.test(e.type) && e.tagName === 'INPUT' ? e.value || e.alt || 'Submit' : '', e.innerText, e.title,
    [...e.querySelectorAll('img[alt], svg title')].map(i => i.alt ?? i.textContent).join(' ')].map(clean).filter(Boolean);
  const multi = e => e.tagName === 'TEXTAREA' || e.isContentEditable;
  const writes = e => multi(e) || (e.tagName === 'INPUT' && !/^(button|submit|image|reset|checkbox|radio|file|range|color)$/.test(e.type));
  const held = e => clean(e.value ?? e.innerText);

  let el = this.nodeType === 1 ? this : this.parentElement;
  if (!el) return null;
  let field = '';
  if (writes(el)) {
    // A space, or Enter with Shift where there are several lines, only adds to the text.
    if (how === 'click' || how === 'space' || (how === 'shift+enter' && multi(el))) return null;
    if (how === 'shift+enter') how = 'enter';
    const asked = [el.getAttribute('aria-label'), el.placeholder, el.dataset?.placeholder, ...[...(el.labels ?? [])].map(l => l.innerText), el.name].map(clean).filter(Boolean);
    field = asked.join(' ') || 'text';
    // Enter in a one-line field presses the form's first submit button.
    const form = el.form ?? find(el, 'form');
    const button = how === 'enter' && !multi(el) && form && [...form.elements].find(b => (b.tagName === 'BUTTON' && b.type === 'submit') || (b.tagName === 'INPUT' && /^(submit|image)$/.test(b.type)));
    if (!button) {
      const all = find(el, 'dialog, form, [role=dialog]');
      return { labels: [], field, how, draft: clean(typed ?? held(el)).slice(0, 600), near: '', dialog: Boolean(all?.matches('dialog, [role=dialog]')) };
    }
    el = button;
  } else {
    const press = find(el, 'button, a[href], summary, input, [role=button], [role=link], [role=menuitem], [role=tab], [role=radio], [role=checkbox], [role=switch], [role=option]');
    if (press) el = press;
    else for (let n = el; n && n !== document.body && clean(n.innerText).length <= 60; n = up(n)) el = n;
    if (el.matches('[role=tab], [role=radio], [role=checkbox], [role=switch], [role=option], [aria-haspopup]:not([aria-haspopup=false]), [aria-expanded], input[type=checkbox], input[type=radio], summary')) return null;
    if (how !== 'click' && !press) return null;
  }
  const box = find(el, 'dialog, form, [role=dialog], [role=alertdialog]');
  const around = box ?? el.ownerDocument;
  const draft = [...around.querySelectorAll('textarea, [contenteditable=""], [contenteditable=true]')]
    .filter(e => !e.closest('[role=search]') && !/^(q|search)$/i.test(e.name ?? '') && !/combobox|searchbox/.test(e.getAttribute('role') ?? '')).map(held).find(Boolean) ?? '';
  return {
    labels: named(el), field, how, draft: clean(draft || (field && typed)).slice(0, 600),
    link: el.tagName === 'A' && /^https?:/.test(el.href) && el.getAttribute('role') !== 'button' && !el.getAttribute('href').startsWith('#'),
    dialog: Boolean(box?.matches('dialog, [role=dialog], [role=alertdialog]')), near: clean(box?.innerText).slice(0, 600),
    card: Boolean(around.querySelector('[autocomplete^="cc-"], [name*="cardnumber" i], [name*="card_number" i], [id*="cardnumber" i], [id*="card-number" i]')),
  };
}

function totalOf() {
  const all = [...(this.ownerDocument.body?.innerText ?? '').matchAll(/(?<!\p{L})total(?!\p{L})[^\d$€£₹¥]{0,40}((?:[$€£₹¥]|USD|EUR|INR|GBP|Rs\.?)\s?\d[\d.,]*|\d[\d.,]*\s?(?:€|USD|EUR|INR|GBP))/giu)];
  return all.at(-1)?.[1] ?? '';
}

// The element at a point of the visible page, looking into frames of other sites too.
export async function nodeAt(s, x, y, session) {
  const at = session ? JSON.parse(await evaluate(s, 'JSON.stringify([scrollX, scrollY])', session)) : await view(s).then(v => [v.x, v.y]);
  const { backendNodeId: node } = await send(s, 'DOM.getNodeForLocation', { x: Math.round(x + at[0]), y: Math.round(y + at[1]) }, session);
  const { node: about } = await send(s, 'DOM.describeNode', { backendNodeId: node }, session);
  const [inner] = [...s.kids].find(([, k]) => about.frameId && k.targetId === about.frameId) ?? [];
  if (!inner) return { node, session };
  const { model } = await send(s, 'DOM.getBoxModel', { backendNodeId: node }, session);
  return nodeAt(s, x - model.content[0], y - model.content[1], inner);
}

async function focused(s) {
  const { result } = await send(s, 'Runtime.evaluate', { expression: 'document.activeElement' });
  if (!result.objectId) return null;
  const { node } = await send(s, 'DOM.describeNode', { objectId: result.objectId });
  if (node.nodeName === 'BODY') return null;
  if (!/^(I?FRAME|OBJECT|EMBED)$|-/.test(node.nodeName) && !node.shadowRoots?.length) return { node: node.backendNodeId };
  return (await capture(s)).filter(e => e.notes.includes('focused')).at(-1) ?? null;
}

async function judge(s, ref, how, typed) {
  const seen = ref && await callOn(s, ref, look, how, typed ?? null);
  const kind = seen && intent(seen);
  if (!kind) return null;
  const label = seen.labels.find(l => l.length <= 80) ?? `Enter in "${clip(seen.field, 60)}"`;
  const total = kind === 'buy' ? await callOn(s, ref, totalOf).catch(() => '') : '';
  return { kind, label: clip(label, 80), draft: kind === 'send' ? seen.draft : '', total };
}

// What a click there would do, and what Enter would do.
export const atPoint = (s, at) => async () => {
  const ref = await nodeAt(s, at.x, at.y).catch(e => {
    if (at.entry || /no node/i.test(e.message)) return at.entry ?? null;
    // Not knowing is no reason to go ahead.
    throw new ToolError(`Could not tell what is at ${at.name}, so it was not clicked. Name the element instead.`);
  });
  return judge(s, ref, 'click');
};
export const onEnter = (s, ref, { typed, how = 'enter' } = {}) => async () => judge(s, ref ?? await focused(s), how, typed);
// A drag that ends on the button it started on presses it.
export const onDrag = (s, from, to) => async () => {
  const what = await atPoint(s, from)();
  // "Swipe to pay" is let go somewhere else.
  if (what && words('(?:swipe|slide|drag) to').test(what.label)) return what;
  return what && (await atPoint(s, to)())?.label === what.label ? what : null;
};
export const onDialog = s => async () => {
  if (!s.dialog || s.dialog.type === 'beforeunload' || s.dialog.type === 'alert') return null;
  const near = squash(s.dialog.message);
  const kind = intent({ labels: ['OK'], dialog: true, near: clip(near, 400) });
  return kind && { kind, label: clip(near, 80), draft: '', total: '' };
};

export const wanted = async () => (await policy.settings()).confirm;

// Asks the user if need be. Returns once it is fine to go on, and throws otherwise.
export async function consent(ctx, s, find, { again = 'make the same call again', times = 1 } = {}) {
  if (!(await wanted())) return;
  const what = await find();
  if (!what) return;
  if (times > 1) throw new ToolError(`${JSON.stringify(what.label)} would ${DOES[what.kind]}, so it can only be pressed once per call. Nothing has been pressed.`);
  const { session } = ctx, navs = s.navs;
  const { url } = await chrome.tabs.get(s.tabId);
  const group = `commit|${session.id}|${s.tabId}|`;
  // Everything the user is shown is part of the key, so a yes never carries over to
  // another text or another price.
  const key = group + JSON.stringify([navs, url, what]);
  dropOthers(group, key);
  const name = JSON.stringify(what.label), upload = what.kind === 'upload';
  const answer = await ask(key, 'commit', session, { ...what, host: policy.siteOf(url), tabId: s.tabId }, WAIT, ctx.signal);
  if (!answer) throw new ToolError(`${upload ? `Nothing has been uploaded yet. This gives ${name} to the site` : `Nothing has been pressed yet. ${name} would ${DOES[what.kind]}`}, so the user is being asked in the OpenBrowsable window. Tell them, then ${again}.`);
  if (!answer.allow) throw new ToolError(`The user said no to ${name}, so it was not ${upload ? 'uploaded' : 'pressed'}. Do not try another way. Ask them how to go on.`);
  if (s.navs !== navs || JSON.stringify(await find().catch(() => null)) !== JSON.stringify(what)) throw new ToolError(`The page changed while the user was deciding about ${name}, so it was not ${upload ? 'uploaded' : 'pressed'}. Take a new snapshot.`);
  ctx.approved = what.label;
  s.approved = { navs, at: Date.now() };
}

// The page's own "Are you sure?" right after a yes does not need a second one.
export const justApproved = s => s.approved?.navs === s.navs && Date.now() - s.approved.at < 30_000;
