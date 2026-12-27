// Makes the file to upload to the Chrome Web Store: dist/openbrowsable-<version>.zip
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'ob-zip-'));
try {
  cpSync(join(root, 'extension'), dir, { recursive: true });
  // The store has the key already. In our copy it only fixes the id.
  const { key, ...manifest } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const file = join(root, 'dist', `openbrowsable-${manifest.version}.zip`);
  mkdirSync(join(root, 'dist'), { recursive: true });
  rmSync(file, { force: true });
  execFileSync('zip', ['-qr', file, '.', '-x', '.*', '*/.*'], { cwd: dir });
  console.log(file);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
