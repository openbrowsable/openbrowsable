// Screenshots, labels drawn on top of them, and recordings.
import { GIFEncoder, quantize, applyPalette } from '../vendor/gifenc.js';
import { send } from './cdp.js';
import { boxOf, view } from './page.js';
import { conceal, paintPointer } from './presence.js';
import { ToolError, sleep } from './util.js';

const FRAMES = 80, PATIENCE = 1000, LIMIT = 10_000;

// Chrome on Windows may stop drawing a tab that is not in front. It then leaves a request for a
// picture without an answer, for more than a minute, and everything after it waits too. While
// somebody watches a tab through a screencast, Chrome does draw it. If the picture still does
// not come, what the screencast showed last is as good, except for a part of the page.
async function capture(s, params) {
  let last = null;
  s.frame = data => { last = data; };
  const shot = send(s, 'Page.captureScreenshot', { format: 'jpeg', quality: 90, optimizeForSpeed: true, ...params }).then(r => r.data);
  shot.catch(() => {}); // it may fail long after nobody waits for it
  try {
    await send(s, 'Page.startScreencast', { format: 'jpeg', quality: 90 }).catch(() => {});
    const data = await Promise.race([shot, sleep(PATIENCE)]) ?? (params.clip ? null : last) ?? await Promise.race([shot, sleep(LIMIT)]);
    if (data) return data;
    throw new ToolError('Chrome gave no picture of this tab. Read it with snapshot instead, or ask the user to bring the tab to the front.');
  } finally {
    s.frame = null;
    send(s, 'Page.stopScreencast').catch(() => {});
  }
}

async function grab(s, params = {}) {
  // The border and the pointer are for the user. In a picture for the agent they
  // would cover things.
  await conceal(s);
  let data;
  try {
    data = await capture(s, params);
  } finally {
    conceal(s, false);
  }
  return createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
}

export async function toBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const jpeg = async (canvas, quality = 0.75) => toBase64(await canvas.convertToBlob({ type: 'image/jpeg', quality }));

function paint(image, width, height, from = [0, 0, image.width, image.height]) {
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, ...from, 0, 0, canvas.width, canvas.height);
  return { canvas, g };
}

export async function shoot(s, { zoomTo, fullPage } = {}) {
  if (fullPage) {
    const { cssContentSize: c } = await send(s, 'Page.getLayoutMetrics');
    const height = Math.min(c.height, 8000);
    const image = await grab(s, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: c.width, height, scale: 1 } });
    const k = Math.min(1, 1400 / c.width);
    const { canvas } = paint(image, c.width * k, height * k);
    return { data: await jpeg(canvas), width: canvas.width, height: canvas.height, cut: c.height > height };
  }
  const v = await view(s);
  const image = await grab(s);
  if (zoomTo) {
    const k = image.width / v.width, pad = 8;
    const x = Math.max(0, zoomTo.x - pad), y = Math.max(0, zoomTo.y - pad);
    const w = Math.min(v.width - x, zoomTo.width + pad * 2), h = Math.min(v.height - y, zoomTo.height + pad * 2);
    const grow = Math.min(3, 1400 / w, 1000 / h);
    const { canvas } = paint(image, w * grow, h * grow, [x * k, y * k, w * k, h * k]);
    return { data: await jpeg(canvas, 0.85), width: canvas.width, height: canvas.height };
  }
  const { canvas, g } = paint(image, v.width * v.scale, v.height * v.scale);
  return { canvas, g, view: v, width: canvas.width, height: canvas.height };
}

export async function shootLabelled(s, entries) {
  const shot = await shoot(s);
  const { g, view: v } = shot;
  const targets = entries.filter(e => e.actionable).slice(0, 300);
  const boxes = await Promise.all(targets.map(e => boxOf(s, e, false).catch(() => null)));
  g.font = '600 11px system-ui, sans-serif';
  g.textBaseline = 'top';
  let drawn = 0;
  targets.forEach((e, i) => {
    const b = boxes[i];
    if (!b || b.x + b.width < 0 || b.y + b.height < 0 || b.x > v.width || b.y > v.height) return;
    const x = b.x * v.scale, y = b.y * v.scale;
    g.strokeStyle = '#d6006c';
    g.lineWidth = 1.5;
    g.strokeRect(x, y, b.width * v.scale, b.height * v.scale);
    const w = g.measureText(e.key).width + 6;
    const ly = Math.max(0, y - 14);
    g.fillStyle = '#d6006c';
    g.fillRect(x, ly, w, 14);
    g.fillStyle = '#fff';
    g.fillText(e.key, x + 3, ly + 1.5);
    drawn++;
  });
  return { ...shot, drawn };
}

export const finish = shot => (shot.data ? shot.data : jpeg(shot.canvas));

export async function recordFrame(s, label, point) {
  if (!s.recording || s.dialog || s.recording.frames.length >= FRAMES) return;
  try {
    const v = await view(s);
    const k = Math.min(1, 900 / v.width);
    const { canvas, g } = paint(await grab(s), v.width * k, v.height * k);
    if (point) {
      g.beginPath();
      g.arc(point.x * k, point.y * k, 12, 0, 7);
      g.strokeStyle = '#d6006c';
      g.lineWidth = 3;
      g.stroke();
      paintPointer(g, s, point.x * k, point.y * k);
    }
    const url = (await chrome.tabs.get(s.tabId)).url;
    s.recording.frames.push({ label, url, canvas, at: Date.now() });
  } catch { /* a missed frame must not fail the action */ }
}

export async function finishRecording(s, format) {
  const { frames } = s.recording;
  s.recording = null;
  if (format === 'html') {
    return { format, count: frames.length, frames: await Promise.all(frames.map(async f => ({ label: f.label, url: f.url, data: await jpeg(f.canvas) }))) };
  }
  const width = Math.max(...frames.map(f => f.canvas.width));
  const height = Math.max(...frames.map(f => f.canvas.height)) + 24;
  const gif = GIFEncoder();
  for (const f of frames) {
    const { canvas, g } = paint(f.canvas, width, height, [0, 0, 1, 1]);
    g.fillStyle = '#1b1b1f';
    g.fillRect(0, 0, width, height);
    g.drawImage(f.canvas, 0, 0);
    g.fillStyle = '#fff';
    g.font = '13px system-ui, sans-serif';
    g.textBaseline = 'middle';
    g.fillText(f.label, 8, height - 12, width - 16);
    const { data } = g.getImageData(0, 0, canvas.width, canvas.height);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), canvas.width, canvas.height, { palette, delay: 1100 });
  }
  gif.finish();
  return { format: 'gif', count: frames.length, data: await toBase64(new Blob([gif.bytes()])) };
}
