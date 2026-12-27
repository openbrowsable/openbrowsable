#!/usr/bin/env node
// Started by Chrome, one per browser profile. It owns the local socket, so the
// browser link never depends on any single agent process staying alive.
import { createServer } from 'node:net';
import { appendFileSync, chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { platform } from 'node:os';
import {
  HOME, RUN_DIR, FrameDecoder, LineDecoder, encodeFrame, encodeLine,
  ensureDir, forget, socketPath, splitForChrome,
} from './protocol.mjs';

ensureDir(HOME);
ensureDir(RUN_DIR);
const AUDIT_DIR = ensureDir(join(HOME, 'audit'));
const id = String(process.pid);
const startedAt = Date.now();
const agents = new Map(); // session id -> socket

const toChrome = message => {
  for (const part of splitForChrome(message)) process.stdout.write(encodeFrame(part));
};

const server = createServer(socket => {
  const decoder = new LineDecoder();
  let session = null;
  socket.on('error', () => {});
  socket.on('data', chunk => {
    let messages;
    try { messages = decoder.push(chunk); } catch { socket.destroy(); return; }
    for (const m of messages) {
      if (!session) {
        // First line must introduce the agent. A live session id cannot be taken over.
        if (m.type !== 'hello' || typeof m.session !== 'string' || agents.has(m.session)) {
          socket.destroy();
          return;
        }
        session = m.session;
        agents.set(session, socket);
        toChrome({ type: 'session', session, client: m.client });
        socket.write(encodeLine({ type: 'ready' }));
      } else if (m.type === 'call' || m.type === 'cancel') {
        toChrome({ ...m, session });
      }
    }
  });
  socket.on('close', () => {
    if (!session) return;
    agents.delete(session);
    toChrome({ type: 'session_end', session });
  });
});

function announce(browser) {
  const info = { ...browser, id, pid: process.pid, socket: socketPath(id), startedAt };
  writeFileSync(join(RUN_DIR, `${id}.json`), JSON.stringify(info), { mode: 0o600 });
}

function audit(entry) {
  const day = new Date(entry.t).toISOString().slice(0, 10);
  appendFileSync(join(AUDIT_DIR, `${day}.jsonl`), JSON.stringify(entry) + '\n', { mode: 0o600 });
}

function stop() {
  forget(id);
  process.exit(0);
}

const frames = new FrameDecoder();
process.stdin.on('data', chunk => {
  for (const m of frames.push(chunk)) {
    if (m.type === 'hello') announce(m.browser);
    else if (m.type === 'audit') audit(m.entry);
    else if (m.type === 'result') agents.get(m.session)?.write(encodeLine(m));
  }
});
process.stdin.on('end', stop);
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

forget(id);
server.listen(socketPath(id), () => {
  if (platform() !== 'win32') chmodSync(socketPath(id), 0o600);
  toChrome({ type: 'host', version: 1, home: HOME });
});
