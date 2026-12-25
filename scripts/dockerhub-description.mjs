#!/usr/bin/env node
// Synchronise l'aperçu Docker Hub (nexos20/noyau) avec DOCKERHUB.md.
//
// Usage : node scripts/dockerhub-description.mjs [--check]
// Variables : DOCKERHUB_USERNAME, DOCKERHUB_TOKEN, DOCKERHUB_REPO (défaut : noyau).
// Sans jeton ou sans utilisateur, le script s'arrête sans erreur (aperçu ignoré).
// Le jeton n'est jamais journalisé.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SHORT_DESCRIPTION = 'Self-hosted developer console: projects, tasks, notes, REST API, MCP tools, CLI and design space.';
export const OVERVIEW_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'DOCKERHUB.md');
export const SHORT_DESCRIPTION_MAX_BYTES = 100;
export const FULL_DESCRIPTION_MAX_BYTES = 25000;
const AUTH_URL = 'https://hub.docker.com/v2/auth/token';

export function readOverview(path = OVERVIEW_PATH) {
  return readFileSync(path, 'utf8');
}

export function validateOverview(fullDescription, shortDescription = SHORT_DESCRIPTION) {
  if (typeof fullDescription !== 'string' || fullDescription.trim() === '') {
    throw new Error('DOCKERHUB.md is empty.');
  }
  const fullBytes = Buffer.byteLength(fullDescription, 'utf8');
  if (fullBytes > FULL_DESCRIPTION_MAX_BYTES) {
    throw new Error(`DOCKERHUB.md is too large: ${fullBytes} bytes (max ${FULL_DESCRIPTION_MAX_BYTES}).`);
  }
  if (typeof shortDescription !== 'string' || shortDescription.trim() === '') {
    throw new Error('SHORT_DESCRIPTION is empty.');
  }
  const shortBytes = Buffer.byteLength(shortDescription, 'utf8');
  if (shortBytes > SHORT_DESCRIPTION_MAX_BYTES) {
    throw new Error(`SHORT_DESCRIPTION is too long: ${shortBytes} bytes (max ${SHORT_DESCRIPTION_MAX_BYTES}).`);
  }
  return { fullBytes, shortBytes };
}

export async function syncDockerHubDescription({
  username,
  token,
  repo = 'noyau',
  fullDescription,
  shortDescription = SHORT_DESCRIPTION,
  fetchImpl = globalThis.fetch,
} = {}) {
  validateOverview(fullDescription, shortDescription);
  if (!username || !token) {
    return { skipped: true, reason: 'missing_credentials' };
  }

  const authResponse = await fetchImpl(AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ identifier: username, secret: token }),
  });
  if (!authResponse.ok) {
    throw new Error(`Docker Hub authentication failed (HTTP ${authResponse.status}).`);
  }
  const authBody = await authResponse.json().catch(() => ({}));
  const accessToken = authBody?.access_token;
  if (!accessToken) {
    throw new Error('Docker Hub authentication returned no access token.');
  }

  const url = `https://hub.docker.com/v2/repositories/${encodeURIComponent(username)}/${encodeURIComponent(repo)}/`;
  const response = await fetchImpl(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ description: shortDescription, full_description: fullDescription }),
  });
  if (!response.ok) {
    throw new Error(`Docker Hub description update failed (HTTP ${response.status}).`);
  }
  return { skipped: false, repository: `${username}/${repo}` };
}

async function main() {
  const fullDescription = readOverview();
  const { fullBytes, shortBytes } = validateOverview(fullDescription);
  if (process.argv.includes('--check')) {
    console.log(`DOCKERHUB.md valid: ${fullBytes} bytes overview, ${shortBytes} bytes short description.`);
    return;
  }
  const username = process.env.DOCKERHUB_USERNAME;
  const token = process.env.DOCKERHUB_TOKEN;
  const repo = process.env.DOCKERHUB_REPO || 'noyau';
  const result = await syncDockerHubDescription({
    username,
    token,
    repo,
    fullDescription,
    shortDescription: process.env.DOCKERHUB_SHORT_DESCRIPTION || SHORT_DESCRIPTION,
  });
  if (result.skipped) {
    console.log('Docker Hub description skipped: DOCKERHUB_USERNAME or DOCKERHUB_TOKEN is not set.');
    return;
  }
  console.log(`Docker Hub description updated: ${result.repository} (${fullBytes} bytes overview).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`[noyau] ${error.message}`);
    process.exit(1);
  });
}
