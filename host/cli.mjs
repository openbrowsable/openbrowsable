#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { platform } from 'node:os';
import { HOME, listBrowsers } from './protocol.mjs';
import { BROWSERS, EXTENSION, LAUNCHER, STORE, about, manifestFile, register, unregister } from './register.mjs';

function install(dirs) {
  const { names, problems } = register(dirs);
  for (const p of problems) console.error(`Not registered for ${p}`);
  if (!names.length) throw new Error('No supported browser found.');
  for (const name of names) console.log(`Registered for ${name}`);
  console.log(`
Next:
1. Add the extension to your browser, if you have not yet:
   ${STORE}
2. Add the server to your agent. For Claude Code:
   claude mcp add --scope user openbrowsable npx openbrowsable@latest mcp
   For others, command: npx  args: ["-y", "openbrowsable@latest", "mcp"]
3. Check with: npx openbrowsable doctor`);
}

function uninstall() {
  for (const name of unregister()) console.log(`Removed from ${name}`);
  console.log(`Logs and recordings are still in ${HOME}
Take openbrowsable out of your agents too, or the next one to start sets it up again.`);
}

function doctor() {
  const line = (ok, what, fix) => console.log(`${ok ? 'ok     ' : 'MISSING'} ${what}${ok ? '' : `\n        -> ${fix}`}`);
  const again = 'start an agent that has openbrowsable, or run: npx openbrowsable install';
  line(existsSync(LAUNCHER), 'helper', again);
  const { node } = about();
  if (node) line(existsSync(node), `node at ${node}`, again);
  if (platform() !== 'win32') {
    for (const [name, dir] of Object.entries(BROWSERS)) if (existsSync(dir)) line(existsSync(manifestFile(dir)), `${name} registration`, again);
  }
  const live = listBrowsers();
  line(live.length > 0, `connected browsers: ${live.map(b => (b.profile ? `${b.profile} (${b.name})` : b.name)).join(', ') || 'none'}`, `open the browser, and add the extension if it is not there yet: ${STORE}\n           If it is there, its ID on chrome://extensions must be ${EXTENSION}`);
  process.exitCode = live.length ? 0 : 1;
}

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === 'mcp') (await import('./mcp-server.mjs')).start();
  else if (command === 'try') await (await import('./mcp-server.mjs')).tryOut(rest[0]);
  else if (command === 'install') install(rest.flatMap((a, i) => (a === '--browser-dir' ? [rest[i + 1]] : [])));
  else if (command === 'uninstall') uninstall();
  else if (command === 'doctor') doctor();
  else if (command === 'id') console.log(EXTENSION);
  else {
    console.log('Usage: openbrowsable <mcp|try|doctor|install|uninstall>');
    process.exitCode = command ? 1 : 0;
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
