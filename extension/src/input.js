// Real mouse and keyboard events, sent through the debugger.
import { ToolError, sleep } from './util.js';
import { send } from './cdp.js';
import { pointAt, pressPointer } from './presence.js';

const MAC = /Mac/.test(globalThis.navigator?.platform ?? '');
const MODS = { alt: 1, option: 1, ctrl: 2, control: 2, cmd: 4, meta: 4, command: 4, shift: 8 };
export const modifierBits = list => (list ?? []).reduce((bits, m) => bits | MODS[m], 0);

const NAMED = {
  enter: ['Enter', 'Enter', 13, '\r'], tab: ['Tab', 'Tab', 9, '\t'], escape: ['Escape', 'Escape', 27], esc: ['Escape', 'Escape', 27],
  backspace: ['Backspace', 'Backspace', 8], delete: ['Delete', 'Delete', 46], space: [' ', 'Space', 32, ' '],
  arrowup: ['ArrowUp', 'ArrowUp', 38], arrowdown: ['ArrowDown', 'ArrowDown', 40], arrowleft: ['ArrowLeft', 'ArrowLeft', 37], arrowright: ['ArrowRight', 'ArrowRight', 39],
  up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39],
  home: ['Home', 'Home', 36], end: ['End', 'End', 35], pageup: ['PageUp', 'PageUp', 33], pagedown: ['PageDown', 'PageDown', 34],
};
for (let i = 1; i <= 12; i++) NAMED[`f${i}`] = [`F${i}`, `F${i}`, 111 + i];

// On a Mac, editing shortcuts are handled above the page, so the command has to be named.
const MAC_EDIT = { 'cmd+a': 'selectAll', 'cmd+c': 'copy', 'cmd+x': 'cut', 'cmd+v': 'paste', 'cmd+z': 'undo', 'cmd+shift+z': 'redo' };

export function parseKeys(keys, mac = MAC) {
  const parts = keys === '+' ? ['+'] : keys === ' ' ? ['space'] : keys.split('+').map(p => p.trim());
  if (keys !== '+' && keys.endsWith('++')) parts.splice(-2, 2, '+');
  const names = parts.slice(0, -1).map(p => p.toLowerCase()).map(p => (p === 'mod' ? (mac ? 'cmd' : 'ctrl') : p));
  let modifiers = 0;
  for (const n of names) {
    if (!(n in MODS)) throw new ToolError(`Unknown modifier "${n}". Use alt, ctrl, cmd, shift or mod.`);
    modifiers |= MODS[n];
  }
  const last = parts.at(-1);
  const named = NAMED[last.toLowerCase()];
  let key, code, keyCode, text;
  if (named) [key, code, keyCode, text] = named;
  else if ([...last].length === 1) {
    const upper = last.toUpperCase();
    key = modifiers & 8 ? upper : last;
    code = /[A-Z]/.test(upper) ? `Key${upper}` : /\d/.test(last) ? `Digit${last}` : '';
    keyCode = /[A-Z0-9]/.test(upper) ? upper.charCodeAt(0) : 0;
    text = key;
  } else throw new ToolError(`Unknown key "${last}".`);
  if (modifiers & ~8) text = undefined;
  const command = mac && modifiers & 4 ? MAC_EDIT[`cmd+${modifiers & 8 ? 'shift+' : ''}${last.toLowerCase()}`] : undefined;
  return { key, code, windowsVirtualKeyCode: keyCode, modifiers, text, commands: command ? [command] : undefined };
}

// Can this put a character in the field with the cursor? Shortcuts such as paste and undo
// can too, so all of them count except selecting and copying.
export const writes = stroke => [...stroke.key].length === 1 && !(stroke.modifiers & 6 && /^[ac]$/i.test(stroke.key));

export async function pressKey(s, stroke) {
  const { text, commands, ...rest } = stroke;
  await send(s, 'Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...rest, ...(text && { text }), ...(commands && { commands }) });
  await send(s, 'Input.dispatchKeyEvent', { type: 'keyUp', ...rest });
}

export async function typeText(s, text, oneByOne) {
  if (!oneByOne) return send(s, 'Input.insertText', { text });
  for (const ch of text) {
    if (ch === '\n') await pressKey(s, parseKeys('Enter'));
    else if (/^[\x20-\x7e]$/.test(ch)) await pressKey(s, { ...parseKeys(ch, false), text: ch, key: ch });
    else await send(s, 'Input.insertText', { text: ch });
    await sleep(8);
  }
}

const mouse = (s, type, x, y, more = {}) => send(s, 'Input.dispatchMouseEvent', { type, x, y, ...more });

export async function move(s, { x, y }) {
  await pointAt(s, { x, y });
  await mouse(s, 'mouseMoved', x, y);
}

export async function click(s, { x, y }, { button = 'left', count = 1, modifiers = 0 } = {}) {
  await pointAt(s, { x, y });
  await mouse(s, 'mouseMoved', x, y, { modifiers });
  pressPointer(s);
  for (let n = 1; n <= count; n++) {
    await mouse(s, 'mousePressed', x, y, { button, clickCount: n, modifiers });
    await mouse(s, 'mouseReleased', x, y, { button, clickCount: n, modifiers });
  }
}

export async function drag(s, a, b) {
  // HTML5 drag and drop takes over the mouse once it starts, so hold its data
  // and replay it as drag events. Plain mouse dragging never triggers this.
  await pointAt(s, a);
  let data = null;
  const seen = (src, method, p) => { if (src.tabId === s.tabId && method === 'Input.dragIntercepted') data = p.data; };
  chrome.debugger.onEvent.addListener(seen);
  await send(s, 'Input.setInterceptDrags', { enabled: true });
  try {
    await mouse(s, 'mouseMoved', a.x, a.y);
    await mouse(s, 'mousePressed', a.x, a.y, { button: 'left', clickCount: 1 });
    pointAt(s, b);
    for (let i = 1; i <= 10 && !data; i++) {
      await mouse(s, 'mouseMoved', a.x + ((b.x - a.x) * i) / 10, a.y + ((b.y - a.y) * i) / 10, { button: 'left', buttons: 1 });
      await sleep(16);
    }
    if (data) for (const type of ['dragEnter', 'dragOver', 'drop']) await send(s, 'Input.dispatchDragEvent', { type, x: b.x, y: b.y, data });
    await mouse(s, 'mouseReleased', b.x, b.y, { button: 'left', clickCount: 1 });
  } finally {
    chrome.debugger.onEvent.removeListener(seen);
    await send(s, 'Input.setInterceptDrags', { enabled: false }).catch(() => {});
  }
}

export async function wheel(s, { x, y }, deltaX, deltaY) {
  await pointAt(s, { x, y });
  await mouse(s, 'mouseWheel', x, y, { deltaX, deltaY });
}
