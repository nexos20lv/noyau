// Copie les sources CLI/MCP du dépôt dans le paquet npm avant publication.
// Usage : npm run sync (depuis packages/noyau-cli) ou npm run pack:cli (racine).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(packageDir, '..', '..');

const files = [
  ['bin/noyau.js', 'bin/noyau.js'],
  ['cli/index.js', 'cli/index.js'],
  ['cli/client.js', 'cli/client.js'],
  ['cli/mcp.js', 'cli/mcp.js'],
  ['shared/mcp.js', 'shared/mcp.js'],
];

for (const [source, target] of files) {
  const from = path.join(repoRoot, source);
  const to = path.join(packageDir, target);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  if (target === 'bin/noyau.js') fs.chmodSync(to, 0o755);
}

console.log(`Paquet noyau-cli synchronisé (${files.length} fichiers).`);
