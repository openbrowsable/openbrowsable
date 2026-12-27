// Tells the browsers on this computer how to start the native host. "openbrowsable mcp" does
// this by itself, so adding the server to an agent is all the setup there is.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOME, HOST_NAME, ensureDir } from './protocol.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const windows = platform() === 'win32';
const read = file => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
export const VERSION = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8')).version;

// Chrome derives the extension id from the public key in the manifest.
export const EXTENSION = (() => {
  const { key } = JSON.parse(readFileSync(join(here, '..', 'extension', 'manifest.json'), 'utf8'));
  const hex = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  return [...hex].map(c => String.fromCharCode(97 + parseInt(c, 16))).join('');
})();
export const STORE = `https://chromewebstore.google.com/detail/${EXTENSION}`;

const MAC = join(homedir(), 'Library', 'Application Support');
const LINUX = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
export const BROWSERS = {
  darwin: {
    Chrome: join(MAC, 'Google/Chrome'), 'Chrome Beta': join(MAC, 'Google/Chrome Beta'), 'Chrome Canary': join(MAC, 'Google/Chrome Canary'),
    'Chrome for Testing': join(MAC, 'Google/ChromeForTesting'), Chromium: join(MAC, 'Chromium'), Edge: join(MAC, 'Microsoft Edge'),
    Brave: join(MAC, 'BraveSoftware/Brave-Browser'), Vivaldi: join(MAC, 'Vivaldi'), Arc: join(MAC, 'Arc/User Data'),
  },
  linux: {
    Chrome: join(LINUX, 'google-chrome'), 'Chrome Beta': join(LINUX, 'google-chrome-beta'), 'Chrome for Testing': join(LINUX, 'google-chrome-for-testing'),
    Chromium: join(LINUX, 'chromium'), Edge: join(LINUX, 'microsoft-edge'), Brave: join(LINUX, 'BraveSoftware/Brave-Browser'), Vivaldi: join(LINUX, 'vivaldi'),
  },
  win32: {
    Chrome: 'HKCU\\Software\\Google\\Chrome', Chromium: 'HKCU\\Software\\Chromium',
    Edge: 'HKCU\\Software\\Microsoft\\Edge', Brave: 'HKCU\\Software\\BraveSoftware\\Brave-Browser',
  },
}[platform()] ?? {};

const quote = s => `'${s.replaceAll("'", `'\\''`)}'`;
export const manifestFile = dir => join(dir, 'NativeMessagingHosts', `${HOST_NAME}.json`);
export const LAUNCHER = join(HOME, windows ? 'native-host.bat' : 'native-host');
const COPY = join(HOME, 'host');
const NOTE = join(COPY, 'about.json');
export const about = () => { try { return JSON.parse(read(NOTE)) ?? {}; } catch { return {}; } };

// Several agents may start at once, so a file is only ever swapped for a finished one.
function put(file, text, mode) {
  if (read(file) === text) return false;
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}`;
  writeFileSync(temporary, text);
  if (mode && !windows) chmodSync(temporary, mode);
  renameSync(temporary, file);
  return true;
}

const newer = (a, b) => {
  const [x, y] = [a, b].map(v => String(v).split(/[.-]/).map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

// The browser starts a copy that stays where it is. The package itself may be in a cache
// that npx clears, or be replaced while the browser is running.
function placeHost() {
  ensureDir(HOME);
  const had = about();
  // Agents can bring different versions. The newest one stays.
  if (had.version && newer(had.version, VERSION) && existsSync(LAUNCHER) && existsSync(had.node)) return { changed: false, ...had };
  let changed = false;
  for (const name of ['native-host.mjs', 'protocol.mjs']) changed = put(join(COPY, name), read(join(here, name))) || changed;
  // Browsers start hosts with a bare PATH, so node is written out in full. The one that is
  // written down stays for as long as it is there, or two agents would keep changing it.
  const node = had.node && existsSync(had.node) ? had.node : process.execPath;
  const host = join(COPY, 'native-host.mjs');
  changed = put(LAUNCHER, windows
    ? `@echo off\r\nset "OPENBROWSABLE_HOME=${HOME}"\r\n"${node}" "${host}" %*\r\n`
    : `#!/bin/sh\nexport OPENBROWSABLE_HOME=${quote(HOME)}\nexec ${quote(node)} ${quote(host)} "$@"\n`, 0o755) || changed;
  return { changed, node };
}

// Returns the browsers that are set up, what went wrong, and whether anything was written.
export function register(dirs = []) {
  let { changed, version = VERSION, node, at } = placeHost();
  // The time of the last change tells agents how long the extension may still need.
  const done = names => { put(NOTE, JSON.stringify({ version, node, at: changed ? Date.now() : at ?? about().at })); return { names, problems, changed }; };
  const manifest = JSON.stringify({
    name: HOST_NAME, description: 'OpenBrowsable', path: LAUNCHER, type: 'stdio', allowed_origins: [`chrome-extension://${EXTENSION}/`],
  }, null, 2);
  const names = [], problems = [];
  if (windows) {
    const file = join(HOME, `${HOST_NAME}.json`);
    changed = put(file, manifest) || changed;
    for (const [name, key] of Object.entries(BROWSERS)) {
      if (changed) execFileSync('reg', ['add', `${key}\\NativeMessagingHosts\\${HOST_NAME}`, '/ve', '/t', 'REG_SZ', '/d', file, '/f'], { stdio: 'ignore' });
      names.push(name);
    }
    return done(names);
  }
  const list = dirs.length ? dirs.map(d => [d, d]) : Object.entries(BROWSERS).filter(([, d]) => existsSync(d));
  for (const [name, dir] of list) {
    // One browser that cannot be set up is no reason to leave out the others.
    try { changed = put(manifestFile(dir), manifest) || changed; names.push(name); } catch (e) { problems.push(`${name}: ${e.message}`); }
  }
  return done(names);
}

export function unregister() {
  const names = [];
  for (const [name, where] of Object.entries(BROWSERS)) {
    if (windows) {
      try { execFileSync('reg', ['delete', `${where}\\NativeMessagingHosts\\${HOST_NAME}`, '/f'], { stdio: 'ignore' }); } catch { continue; }
    } else {
      if (!existsSync(manifestFile(where))) continue;
      rmSync(manifestFile(where));
    }
    names.push(name);
  }
  rmSync(COPY, { recursive: true, force: true });
  for (const file of [LAUNCHER, join(HOME, `${HOST_NAME}.json`)]) rmSync(file, { force: true });
  return names;
}
