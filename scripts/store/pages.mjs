// The made-up apps the agents use in the store pictures: a shop, a team tool and a sprint board.
const doc = (title, css, body) => `<!doctype html><meta charset="utf-8"><title>${title}</title><style>
  * { box-sizing: border-box; margin: 0 }
  body { background: #fff; color: #1b1f1d; font: 15px/1.45 system-ui; -webkit-font-smoothing: antialiased }
  header { display: flex; align-items: center; gap: 26px; height: 56px; padding: 0 30px; border-bottom: 1px solid #e9eae7; color: #565d59; font-size: 14px }
  header > :last-child { margin-left: auto }
  h1 { font-size: 25px; line-height: 1.2; letter-spacing: -.01em }
  button { width: 100%; padding: 12px 18px; border: 0; border-radius: 9px; background: var(--b); color: #fff; font: 600 15px/1.3 system-ui }
  input { width: 100%; padding: 10px 12px; border: 1px solid #c6cac7; border-radius: 9px; background: #fff; color: inherit; font: inherit }
  label { display: grid; gap: 5px; font-size: 14px; font-weight: 600; color: #3f4643 } label input { font-weight: 400; font-size: 15px; color: #1b1f1d }
  ${css}</style>${body}`;

const LAMP = '<svg viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="#e6ece4"/><path d="M39 36h30l7 27H32z" fill="#fff" opacity=".75"/><path d="M22 62V31q0-14 14-14h18v7" fill="none" stroke="#1f4a3b" stroke-width="3.500" stroke-linecap="round"/><path d="M38 37a16 14 0 0 1 32 0z" fill="#d8612a"/><rect x="11" y="61" width="23" height="5" rx="2.500" fill="#1f4a3b"/></svg>';
const CLIP = '<svg viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="#e1e8f3"/><g fill="none" stroke-width="4" stroke-linecap="round"><path d="M27 12v52" stroke="#1f4a3b"/><path d="M40 12v40q0 14 14 14h8" stroke="#8a97ad"/><path d="M53 12v32" stroke="#d8612a"/></g><rect x="15" y="31" width="50" height="19" rx="9.500" fill="#2f5fb3"/><g fill="#fff"><circle cx="27" cy="40.500" r="3"/><circle cx="40" cy="40.500" r="3"/><circle cx="53" cy="40.500" r="3"/></g></svg>';
const SHOP = `:root { --b: #1f4a3b } .logo { font: 700 23px Georgia, serif; color: var(--b) }
  .item { display: grid; grid-template-columns: 72px 1fr auto; gap: 14px; align-items: center; padding: 12px 0; border-bottom: 1px solid #e9eae7 } .item svg { width: 72px; display: block } .item p { color: #6a716d; font-size: 14px }
  .box { padding: 18px; border-radius: 14px; background: #f3f5f1 } .sum { display: flex; justify-content: space-between; padding: 4px 0 } .total { margin: 8px 0 14px; padding-top: 11px; border-top: 1px solid #d5dad4; font-size: 21px; font-weight: 700 }`;
const shopTop = '<header><b class="logo">Birch</b><span class="wide">Lighting</span><span class="wide">Desks</span><span class="wide">Journal</span><span>Cart (2)</span></header>';
const item = (svg, name, more, price) => `<div class="item">${svg}<div><b>${name}</b><p>${more}</p></div><span>${price}</span></div>`;

const TEAM = `:root { --b: #27408b } body { min-height: 100vh; background: #f2f4f9 } .logo { display: flex; align-items: center; gap: 9px; font-size: 18px; font-weight: 700; color: #1d2b50 } .logo svg { width: 24px }
  header { background: #fff } form { display: grid; gap: 14px; width: 306px; margin: 30px auto 0; padding: 26px; border: 1px solid #dfe3ec; border-radius: 16px; background: #fff } form p { margin-top: -8px; color: #626b80; font-size: 14px }
  @media (max-width: 520px) { form { width: auto; margin: 22px 20px 0 } }`;
const harbor = '<b class="logo"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#27408b"/><path d="M12 5v13M7 9.500h10M5.500 13.500q1 5 6.500 5t6.500-5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>Harbor</b>';

const face = (letter, color) => `<i class="who" style="background:${color}">${letter}</i>`;
const card = (text, tag, color, who, more = '') => `<article ${more}><b style="color:${color}">${tag}</b><p>${text}</p>${who}</article>`;
const BOARD = `:root { --b: #5b3aa8 } header b { color: #1b1f1d; font-size: 17px } main { padding: 20px 20px 0 } .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 16px } .cols section { padding: 12px; border-radius: 14px; background: #f1f1f5; min-height: 370px } h2 { font-size: 15px; display: flex; justify-content: space-between } h2 span { color: #7a7a86; font-weight: 500 }
  article { position: relative; margin-top: 10px; padding: 12px 13px 13px; border-radius: 10px; background: #fff; box-shadow: 0 1px 3px #1b1f1d26 } article b { font-size: 12.500px } article p { margin: 2px 0 10px; font-weight: 600 } .who { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; color: #fff; font: 600 11px system-ui }`;

export const PAGES = {
  '/cart': doc('Your cart', `${SHOP} main { display: grid; grid-template-columns: 1fr 250px; gap: 30px; margin-left: 166px; padding: 18px 30px 0 20px } .promo { display: grid; grid-template-columns: 1fr auto; gap: 8px; margin-bottom: 14px } .promo button { width: auto; padding: 10px 16px } .off { color: #18794e; font-weight: 600 } [hidden] { display: none }
    @media (max-width: 520px) { .wide { display: none } header { padding: 0 20px } main { grid-template-columns: 1fr; gap: 14px; margin: 0; padding: 18px 20px 0 } .item { padding: 9px 0 } .item svg { width: 58px } .item { grid-template-columns: 58px 1fr auto } .box > button { display: none } .total { margin-bottom: 0 } }`,
  `${shopTop}<main><section><h1>Your cart</h1>${item(LAMP, 'Arc desk lamp', 'Terracotta', '$48.00')}${item(CLIP, 'Cable clip', 'Holds three', '$6.00')}</section>
    <div class="box"><div class="promo"><input aria-label="Promo code" placeholder="Promo code"><button onclick="off.hidden = false; total.textContent = '$43.20'">Apply</button></div>
    <div class="sum"><span>Subtotal</span><span>$54.00</span></div><div class="sum off" id="off" hidden><span>SAVE20</span><span>-$10.80</span></div><div class="sum total"><span>Total</span><span id="total">$54.00</span></div><button>Check out</button></div></main>`),
  '/checkout': doc('Checkout', `${SHOP} main { display: grid; grid-template-columns: 296px 1fr; gap: 40px; padding: 24px 30px } dl { margin: 14px 0 16px; border-top: 1px solid #e9eae7 } dl div { padding: 10px 0; border-bottom: 1px solid #e9eae7 } dt { color: #6a716d; font-size: 13.500px } dd { margin: 0; font-weight: 600 } .pay { display: flex; justify-content: space-between; margin-bottom: 14px; font-size: 21px; font-weight: 700 }`,
  `${shopTop}<main><section><h1>Checkout</h1><dl><div><dt>Deliver to</dt><dd>Sam Reed, 14 Quay Street</dd></div><div><dt>Pay with</dt><dd>Card ending in 4242</dd></div></dl><div class="pay"><span>Total</span><span>$43.20</span></div><button>Place order</button></section>
    <section class="box">${item(LAMP, 'Arc desk lamp', 'Terracotta', '$48.00')}${item(CLIP, 'Cable clip', 'Holds three', '$6.00')}</section></main>`),
  '/signup': doc('Sign up', TEAM, `<header>${harbor}<span>Log in</span></header><form onsubmit="return false"><h1>Create your account</h1><p>Free for teams of up to five.</p><label>Name <input value="Sam Reed"></label><label>Work email <input value="sam@example.com"></label><label>Team <input value="Night shift"></label><button>Create account</button></form>`),
  '/login': doc('Log in', TEAM, `<header>${harbor}<span>Staging</span></header><form onsubmit="return false"><h1>Welcome back</h1><p>Log in to the staging copy.</p><label>Work email <input value="sam@example.com"></label><label>Password <input type="password" value="not-a-real-one"></label><button>Log in</button></form>`),
  '/board': doc('Sprint 14', BOARD, `<header><b>Sprint 14</b><span>6 days left</span></header><main><h1>Web team</h1><div class="cols"><section><h2>Doing <span>3</span></h2>${card('Fix promo code', 'Checkout', '#1a5fb4', face('S', '#1f4a3b'), 'role="button" tabindex="0" aria-label="Fix promo code"')}${card('Dark mode', 'Settings', '#7a3ea8', face('M', '#8a4b12'))}${card('Faster search', 'Reports', '#18794e', face('A', '#27408b'))}</section><section><h2>Done <span>3</span></h2>${card('Cookie notice', 'Legal', '#8a4b12', face('A', '#27408b'))}${card('Export as CSV', 'Reports', '#18794e', face('S', '#1f4a3b'))}${card('Invite by link', 'Teams', '#1a5fb4', face('M', '#8a4b12'))}</section></div></main>`),
};
