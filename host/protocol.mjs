// Wire formats shared by the native host, the MCP server and the tests.
import { homedir, platform } from 'node:os';
import { join } from 'node:path';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';

// Goes up when this and the extension would no longer understand each other. The same
// number is in extension/src/bridge.js.
export const PROTOCOL = 1;
export const HOST_NAME = 'com.openbrowsable.host';
export const HOME = process.env.OPENBROWSABLE_HOME || join(homedir(), '.openbrowsable');
export const RUN_DIR = join(HOME, 'run');

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

export function socketPath(id) {
  return platform() === 'win32' ? `\\\\.\\pipe\\openbrowsable-${id}` : join(RUN_DIR, `${id}.sock`);
}

// Chrome native messaging: 32-bit native-endian length, then UTF-8 JSON.
export function encodeFrame(message) {
  const body = Buffer.from(JSON.stringify(message));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length);
  return Buffer.concat([head, body]);
}

export class FrameDecoder {
  #chunks = [];
  #size = 0;
  push(chunk) {
    this.#chunks.push(chunk);
    this.#size += chunk.length;
    const out = [];
    while (this.#size >= 4) {
      if (this.#chunks[0].length < 4) this.#merge();
      const need = this.#chunks[0].readUInt32LE(0) + 4;
      if (this.#size < need) break;
      this.#merge();
      const all = this.#chunks[0];
      out.push(JSON.parse(all.subarray(4, need).toString('utf8')));
      const rest = all.subarray(need);
      this.#chunks = rest.length ? [rest] : [];
      this.#size = rest.length;
    }
    return out;
  }
  #merge() {
    if (this.#chunks.length > 1) this.#chunks = [Buffer.concat(this.#chunks)];
  }
}

// Chrome drops host -> extension messages above 1 MB, so big ones are split.
// 150k characters stays under the limit even if every character is escaped.
const PART = 150_000;
let chunkSeq = 0;
export function splitForChrome(message) {
  const json = JSON.stringify(message);
  if (json.length <= PART) return [message];
  const id = ++chunkSeq;
  const n = Math.ceil(json.length / PART);
  return Array.from({ length: n }, (_, i) => ({
    type: 'chunk', id, i, n, data: json.slice(i * PART, (i + 1) * PART),
  }));
}

// Local socket: one JSON document per line.
export class LineDecoder {
  #parts = [];
  push(chunk) {
    const out = [];
    let start = 0;
    for (let i = chunk.indexOf(10); i !== -1; i = chunk.indexOf(10, start)) {
      this.#parts.push(chunk.subarray(start, i));
      const line = Buffer.concat(this.#parts).toString('utf8');
      this.#parts = [];
      start = i + 1;
      if (line.trim()) out.push(JSON.parse(line));
    }
    if (start < chunk.length) this.#parts.push(chunk.subarray(start));
    return out;
  }
}
export const encodeLine = message => JSON.stringify(message) + '\n';

const alive = pid => {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

// Every browser profile with the extension runs one host, announced by one file.
export function listBrowsers() {
  let names = [];
  try { names = readdirSync(RUN_DIR).filter(n => n.endsWith('.json')); } catch { return []; }
  const found = [];
  for (const name of names) {
    const file = join(RUN_DIR, name);
    try {
      const info = JSON.parse(readFileSync(file, 'utf8'));
      if (alive(info.pid)) found.push(info);
      else forget(info.id);
    } catch { /* half-written or already gone */ }
  }
  return found.sort((a, b) => b.startedAt - a.startedAt);
}

export function forget(id) {
  rmSync(join(RUN_DIR, `${id}.json`), { force: true });
  if (platform() !== 'win32') rmSync(socketPath(id), { force: true });
}
