// Prints what CHANGELOG.md says about one version: node scripts/changes.mjs 0.1.1
import { readFileSync } from 'node:fs';

const version = process.argv[2];
const part = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8').split(/^## /m).find(p => p.split(/\s/)[0] === version);
if (!part) {
  console.error(`CHANGELOG.md says nothing about ${version}.`);
  process.exit(1);
}
console.log(part.slice(part.indexOf('\n')).trim());
