import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

export async function startServer(overrides = {}) {
  const requestedPort = Number.parseInt(String(overrides.PORT ?? ''), 10);
  const port = Number.isFinite(requestedPort) && requestedPort > 0 ? requestedPort : await freePort();
  const dataDir = overrides.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'noyau-test-'));
  const ownsDataDir = !overrides.DATA_DIR;
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: 'development',
    HOST: '127.0.0.1',
    PORT: String(port),
    SERVER_PORT: String(port),
    APP_URL: `http://127.0.0.1:${port}`,
    DATA_DIR: dataDir,
    ALLOWED_EMAILS: 'dev@noyau.local,other@noyau.local',
    DEV_LOGIN_EMAIL: 'dev@noyau.local',
    API_RATE_LIMIT_MAX: '1000',
    API_RATE_LIMIT_WINDOW_MS: '60000',
    ...overrides,
  };
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

  let exitInfo = null;
  const exitPromise = new Promise((resolve) => {
    child.once('exit', (code, signal) => {
      exitInfo = { code, signal };
      resolve(exitInfo);
    });
  });

  let healthy = false;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) break;
    try {
      const response = await fetch(`${base}/healthz`);
      if (response.ok) {
        healthy = true;
        break;
      }
    } catch {
      // not ready yet
    }
    await sleep(50);
  }
  if (!healthy) {
    child.kill('SIGKILL');
    throw new Error(`Serveur de test non démarré.\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`);
  }

  return {
    base,
    port,
    dataDir,
    child,
    env,
    get logs() { return { stdout, stderr }; },
    async stop(signal = 'SIGTERM') {
      if (exitInfo) return exitInfo;
      child.kill(signal);
      const timeout = sleep(8000).then(() => ({ code: 'timeout', signal: null }));
      const result = await Promise.race([exitPromise, timeout]);
      if (result.code === 'timeout') child.kill('SIGKILL');
      return result;
    },
    cleanup() {
      if (ownsDataDir) fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

export async function call(base, urlPath, options = {}) {
  const headers = { ...(options.headers || {}) };
  let body;
  if (options.body !== undefined) {
    headers['content-type'] = headers['content-type'] || 'application/json';
    body = JSON.stringify(options.body);
  } else if (options.rawBody !== undefined) {
    body = options.rawBody;
  }
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.cookie) headers.cookie = options.cookie;
  if (options.csrf) headers['x-csrf-token'] = options.csrf;
  const response = await fetch(`${base}${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body,
    redirect: 'manual',
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, headers: response.headers, json, text };
}

export async function loginDev(base, email = 'dev@noyau.local') {
  const login = await call(base, '/api/auth/dev', { method: 'POST', body: { email } });
  if (login.status !== 200) throw new Error(`Connexion dev impossible : ${login.status} ${login.text}`);
  const setCookie = login.headers.get('set-cookie') || '';
  const cookie = setCookie.split(';')[0];
  const me = await call(base, '/api/auth/me', { cookie });
  return { cookie, setCookie, csrf: me.json.data.csrfToken, me: me.json.data };
}

export function localDateOnly(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
