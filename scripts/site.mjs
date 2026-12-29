// Shows the website on this computer: npm run site [-- port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../site/', import.meta.url));
const TYPES = { '.txt': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.vtt': 'text/vtt; charset=utf-8' };
const wanted = Number(process.argv[2]) || 4321;

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = join(root, path.endsWith('/') ? `${path}index.html` : path);
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) throw new Error('outside');
    const body = await readFile(file);
    // Never kept by the browser, so a reload always shows the latest change.
    const head = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
    // A browser asks for a film piece by piece, and can only jump to a place in it this way.
    const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '') ?? [];
    if (from !== undefined && Number(from) < body.length) {
      const end = Math.min(to ? Number(to) : Infinity, body.length - 1);
      res.writeHead(206, { ...head, 'content-range': `bytes ${from}-${end}/${body.length}` });
      return res.end(body.subarray(Number(from), end + 1));
    }
    res.writeHead(200, head);
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  }
});
server.on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.error(`Port ${wanted} is taken. Try another: npm run site -- ${wanted + 1}`);
  process.exit(1);
});
// Only this computer can reach it.
server.listen(wanted, 'localhost', () => console.log(`http://localhost:${wanted}`));
