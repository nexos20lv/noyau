#!/usr/bin/env node
// Génère les notes de la release GitHub à partir de CHANGELOG.md et de la version.
//
// Usage :
//   node scripts/release-notes.mjs           # écrit les notes Markdown sur la sortie standard
//   node scripts/release-notes.mjs --check   # vérifie la cohérence des versions (sans réseau)

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const REPO = 'nexos20lv/noyau';
export const DOCKERHUB_IMAGE = 'nexos20/noyau';
export const NPM_PACKAGE = 'noyau-cli';
// Même liste que packages/noyau-cli/scripts/sync.js.
export const CLI_PACKAGE_FILES = [
  ['bin/noyau.js', 'bin/noyau.js'],
  ['cli/index.js', 'cli/index.js'],
  ['cli/client.js', 'cli/client.js'],
  ['cli/mcp.js', 'cli/mcp.js'],
  ['shared/mcp.js', 'shared/mcp.js'],
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function readVersion(root = ROOT) {
  return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
}

export function changelogSection(changelog, version) {
  const heading = new RegExp(`^## \\[${escapeRegExp(version)}\\][^\\n]*$`, 'm');
  const match = heading.exec(changelog);
  if (!match) return null;
  const rest = changelog.slice(match.index + match[0].length);
  const next = rest.search(/^## \[/m);
  return (next === -1 ? rest : rest.slice(0, next)).trim();
}

export function buildReleaseNotes({ version, changelog, repo = REPO, dockerHubImage = DOCKERHUB_IMAGE, npmPackage = NPM_PACKAGE }) {
  const tag = `v${version}`;
  const section = changelogSection(changelog, version);
  if (!section) throw new Error(`CHANGELOG.md : section « ## [${version}] » absente.`);
  const [major, minor] = version.split('.');
  const refLine = new RegExp(`^\\[${escapeRegExp(version)}\\]:\\s*(\\S+)`, 'm').exec(changelog);
  const compareUrl = refLine ? refLine[1] : `https://github.com/${repo}/releases/tag/${tag}`;
  return [
    section,
    '',
    '---',
    '',
    '## Images Docker',
    '',
    '```bash',
    `docker pull ${dockerHubImage}:${version}`,
    `docker pull ghcr.io/${repo}:${version}`,
    '```',
    '',
    `Images multi-architecture \`linux/amd64\` et \`linux/arm64\`, avec les tags \`${version}\`, \`${major}.${minor}\`, \`latest\`, \`main\` et \`sha-…\`.`,
    'Mise à jour : `docker compose pull && docker compose up -d` (les données restent dans le volume `noyau-data`).',
    '',
    '## Paquet npm',
    '',
    '```bash',
    `npm install -g ${npmPackage}@${version}`,
    '```',
    '',
    'La CLI `noyau` et le serveur MCP stdio sont inclus, sans dépendance.',
    '',
    `**Changelog complet** : ${compareUrl}`,
  ].join('\n');
}

export function checkVersionConsistency(root = ROOT) {
  const errors = [];
  const version = readVersion(root);

  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  if (lock.version !== version) errors.push(`package-lock.json : version ${lock.version} au lieu de ${version}.`);
  if (lock.packages?.['']?.version !== version) {
    errors.push(`package-lock.json (packages[""]) : version ${lock.packages?.['']?.version} au lieu de ${version}.`);
  }

  const cli = JSON.parse(readFileSync(join(root, 'packages/noyau-cli/package.json'), 'utf8'));
  if (cli.version !== version) errors.push(`packages/noyau-cli/package.json : version ${cli.version} au lieu de ${version}.`);

  // Le paquet npm contient des copies : elles doivent être identiques aux sources.
  for (const [source, target] of CLI_PACKAGE_FILES) {
    const from = join(root, source);
    const to = join(root, 'packages/noyau-cli', target);
    const same = existsSync(to) && readFileSync(from).equals(readFileSync(to));
    if (!same) errors.push(`packages/noyau-cli/${target} diffère de ${source} : lancez npm run sync:cli.`);
  }

  const [major, minor] = version.split('.');
  const label = `'NOYAU v${major}.${minor}'`;
  for (const lang of ['fr', 'en']) {
    const text = readFileSync(join(root, 'src/lib/translations', `${lang}.js`), 'utf8');
    if (!text.includes(label)) errors.push(`src/lib/translations/${lang}.js : libellé ${label} absent.`);
  }

  const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
  if (!changelogSection(changelog, version)) errors.push(`CHANGELOG.md : section « ## [${version}] » absente.`);

  return { version, errors };
}

async function main() {
  if (process.argv.includes('--check')) {
    const { version, errors } = checkVersionConsistency();
    if (errors.length) {
      for (const error of errors) console.error(`[noyau] ${error}`);
      process.exit(1);
    }
    console.log(`Versions cohérentes pour ${version}.`);
    return;
  }
  const version = readVersion();
  const changelog = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');
  console.log(buildReleaseNotes({ version, changelog: changelogSection(changelog, version) ? changelog : '' }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`[noyau] ${error.message}`);
    process.exit(1);
  });
}
