import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { config } from '../config.js';
import { AppError } from '../errors.js';
import { t } from '../i18n.js';
import { broadcastChange } from './events.js';

const execFileAsync = promisify(execFile);
const MAX_LOGS = 200;

const state = {
  phase: 'idle', // idle | checking | updating | success | error
  available: false,
  currentCommit: null,
  latestCommit: null,
  behind: 0,
  commits: [],
  dirty: false,
  checkedAt: null,
  lastUpdateAt: null,
  error: null,
  logs: [],
};

let restartTimer = null;

function appRoot() {
  return path.resolve(process.cwd());
}

function readVersion(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || config.version;
  } catch {
    return config.version;
  }
}

function redact(text) {
  return String(text ?? '').replace(/\/\/[^/@\s]+@/g, '//***@').trim();
}

function errorMessage(error) {
  const raw = error?.stderr?.toString?.().trim() || error?.message || String(error);
  return redact(raw).slice(0, 2000);
}

function pushLog(line) {
  const text = redact(line);
  if (!text) return;
  state.logs.push(`${new Date().toISOString()}  ${text}`);
  if (state.logs.length > MAX_LOGS) state.logs.splice(0, state.logs.length - MAX_LOGS);
}

async function git(args, { root, timeout = 30_000 } = {}) {
  const { stdout } = await execFileAsync('git', args, {
    cwd: root,
    timeout,
    maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
  });
  return stdout.trim();
}

async function runNpm(args, root, timeout = 300_000) {
  const { stdout, stderr } = await execFileAsync('npm', args, {
    cwd: root,
    timeout,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, NODE_ENV: 'development' },
  });
  const tail = `${stdout || ''}${stderr ? `\n${stderr}` : ''}`.trim().split('\n').slice(-4).join('\n');
  if (tail) pushLog(tail);
}

async function accessInfo(root) {
  if (process.env.UPDATE_ENABLED === 'false') {
    return { enabled: false, reason: 'disabled', mode: null, canApply: false };
  }
  // Official image: no .git and no git binary. Check GitHub commits only.
  if (process.env.NOYAU_RUNTIME === 'docker') {
    return { enabled: true, reason: 'docker', mode: 'docker', canApply: false };
  }
  // Pterodactyl containers with a cloned repository keep the built-in update.
  if (!fs.existsSync(path.join(root, '.git'))) {
    return { enabled: false, reason: 'no_git', mode: null, canApply: false };
  }
  try {
    const inside = await git(['rev-parse', '--is-inside-work-tree'], { root });
    if (inside !== 'true') return { enabled: false, reason: 'no_git', mode: null, canApply: false };
  } catch {
    return { enabled: false, reason: 'no_git', mode: null, canApply: false };
  }
  return { enabled: true, reason: null, mode: 'git', canApply: true };
}

function unavailableMessage(reason) {
  if (reason === 'docker') return t('update.docker');
  if (reason === 'no_git') return t('update.noGit');
  return t('update.disabled');
}

async function readDirty(root) {
  const raw = await git(['status', '--porcelain', '--untracked-files=no'], { root });
  return Boolean(raw);
}

async function refreshCommits(root) {
  const branch = config.update.branch;
  const remoteRef = `origin/${branch}`;
  const current = await git(['rev-parse', 'HEAD'], { root });
  const latest = await git(['rev-parse', remoteRef], { root });
  const behind = Number(await git(['rev-list', '--count', `HEAD..${remoteRef}`], { root })) || 0;
  const logRaw = behind
    ? await git(['log', '--format=%h%x09%s', '-n', '20', `HEAD..${remoteRef}`], { root })
    : '';
  state.currentCommit = current;
  state.latestCommit = latest;
  state.behind = behind;
  state.available = behind > 0;
  state.commits = logRaw
    ? logRaw.split('\n').filter(Boolean).map((line) => {
      const [hash, ...rest] = line.split('\t');
      return { hash, subject: rest.join('\t') };
    })
    : [];
}

function dockerRevision() {
  const revision = String(process.env.NOYAU_REVISION || '').trim();
  return /^[0-9a-f]{40}$/i.test(revision) ? revision : null;
}

async function githubFetch(apiPath) {
  const base = String(process.env.GITHUB_API_URL || 'https://api.github.com').trim().replace(/\/+$/, '');
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'noyau',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = config.repos?.github?.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${base}${apiPath}`, {
    headers,
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status}`);
  }
  return response.json();
}

async function refreshCommitsDocker() {
  const repo = config.update.repo;
  const branch = config.update.branch;
  state.currentCommit = dockerRevision();
  const head = await githubFetch(`/repos/${repo}/commits/${encodeURIComponent(branch)}`);
  state.latestCommit = head?.sha ?? null;
  if (!state.currentCommit) {
    state.behind = 0;
    state.available = false;
    state.commits = [];
    pushLog(t('update.revisionUnknown'));
    return;
  }
  if (state.latestCommit === state.currentCommit) {
    state.behind = 0;
    state.available = false;
    state.commits = [];
    return;
  }
  let compare;
  try {
    compare = await githubFetch(`/repos/${repo}/compare/${state.currentCommit}...${encodeURIComponent(branch)}`);
  } catch {
    throw new Error(t('update.compareUnknown'));
  }
  const behind = Number(compare?.ahead_by) || 0;
  state.behind = behind;
  state.available = behind > 0;
  state.commits = (compare?.commits || [])
    .map((item) => ({
      hash: String(item.sha || '').slice(0, 7),
      subject: String(item.commit?.message || '').split('\n')[0],
    }))
    .reverse()
    .slice(0, 20);
}

export async function getUpdateStatus(root = appRoot()) {
  const access = await accessInfo(root);
  let dirty = access.mode === 'git' ? state.dirty : false;
  if (access.mode === 'git') {
    try {
      dirty = await readDirty(root);
    } catch {
      // ignore
    }
  }
  const currentCommit = state.currentCommit
    ?? (access.mode === 'docker' ? dockerRevision() : null);
  return {
    enabled: access.enabled,
    canApply: access.canApply,
    mode: access.mode,
    reason: access.reason,
    message: access.reason ? unavailableMessage(access.reason) : null,
    version: readVersion(root),
    branch: config.update.branch,
    currentCommit,
    latestCommit: state.latestCommit,
    behind: state.behind,
    available: access.enabled ? state.available : false,
    commits: state.commits,
    dirty,
    phase: state.phase,
    checkedAt: state.checkedAt,
    lastUpdateAt: state.lastUpdateAt,
    error: state.error,
    logs: state.logs,
    auto: config.update.auto,
    checkHours: config.update.checkHours,
  };
}

export async function checkForUpdates(root = appRoot()) {
  const access = await accessInfo(root);
  if (!access.enabled) return getUpdateStatus(root);
  if (state.phase === 'updating') throw new AppError(409, 'update_running', t('update.busy'));
  state.phase = 'checking';
  state.error = null;
  broadcastChange({ type: 'update', phase: 'checking' });
  try {
    if (access.mode === 'docker') {
      pushLog(t('update.logDockerCheck').replace('{repo}', config.update.repo));
      await refreshCommitsDocker();
    } else {
      pushLog(`git fetch origin ${config.update.branch}`);
      await git(['fetch', '--prune', 'origin', config.update.branch], { root, timeout: 120_000 });
      await refreshCommits(root);
      state.dirty = await readDirty(root);
    }
    state.checkedAt = new Date().toISOString();
    state.phase = 'idle';
    pushLog(state.available ? `${state.behind} commit(s) disponible(s)` : 'Déjà à jour');
  } catch (error) {
    state.phase = 'error';
    state.error = errorMessage(error);
    pushLog(`Échec de la vérification : ${state.error}`);
  }
  broadcastChange({ type: 'update', phase: state.phase });
  return getUpdateStatus(root);
}

async function runUpdate(root) {
  const branch = config.update.branch;
  const remoteRef = `origin/${branch}`;
  try {
    pushLog(t('update.logFetch'));
    await git(['fetch', '--prune', 'origin', branch], { root, timeout: 120_000 });
    const behind = Number(await git(['rev-list', '--count', `HEAD..${remoteRef}`], { root })) || 0;
    if (!behind) {
      state.phase = 'idle';
      state.available = false;
      state.behind = 0;
      state.checkedAt = new Date().toISOString();
      pushLog(t('update.logUpToDate'));
      broadcastChange({ type: 'update', phase: state.phase });
      return;
    }
    pushLog(t('update.logPull').replace('{count}', String(behind)));
    await git(['merge', '--ff-only', remoteRef], { root, timeout: 60_000 });
    pushLog(t('update.logInstall'));
    await runNpm(['ci', '--include=dev'], root);
    pushLog(t('update.logBuild'));
    await runNpm(['run', 'build'], root);
    await refreshCommits(root);
    state.dirty = false;
    state.phase = 'success';
    state.available = false;
    state.behind = 0;
    state.error = null;
    state.lastUpdateAt = new Date().toISOString();
    pushLog(t('update.logDone'));
    broadcastChange({ type: 'update', phase: 'success' });
    scheduleRestart(root);
  } catch (error) {
    state.phase = 'error';
    state.error = errorMessage(error);
    pushLog(`${t('update.logFailed')} : ${state.error}`);
    broadcastChange({ type: 'update', phase: 'error' });
  }
}

export async function startUpdate(root = appRoot()) {
  const access = await accessInfo(root);
  if (!access.canApply) throw new AppError(409, 'update_unavailable', unavailableMessage(access.reason));
  if (state.phase === 'updating' || state.phase === 'checking') {
    throw new AppError(409, 'update_running', t('update.busy'));
  }
  if (await readDirty(root)) {
    state.dirty = true;
    throw new AppError(409, 'update_dirty', t('update.dirty'));
  }
  state.phase = 'updating';
  state.error = null;
  state.logs = [];
  pushLog(t('update.logStart'));
  broadcastChange({ type: 'update', phase: 'updating' });
  void runUpdate(root);
  return getUpdateStatus(root);
}

function scheduleRestart(root) {
  if (process.env.UPDATE_RESTART === 'false' || restartTimer) return;
  restartTimer = setTimeout(() => {
    restartTimer = null;
    launchRestart(root);
  }, 1200);
}

function launchRestart(root) {
  const watched = process.execArgv.some((arg) => arg === '--watch' || arg.startsWith('--watch='));
  if (!watched && process.pid !== 1) {
    const entryArgs = process.argv.slice(1);
    if (entryArgs.length) {
      // Delayed detached child: starts once the old process has released the port.
      const script = `const { spawn } = require('node:child_process');
setTimeout(() => {
  const child = spawn(process.execPath, ${JSON.stringify(entryArgs)}, { cwd: ${JSON.stringify(root)}, stdio: 'inherit', detached: true, env: process.env });
  child.unref();
}, 1500);`;
      try {
        const helper = spawn(process.execPath, ['-e', script], {
          cwd: root,
          stdio: 'ignore',
          detached: true,
          env: process.env,
        });
        helper.unref();
      } catch (error) {
        console.error('[noyau] redémarrage impossible :', error.message);
      }
    }
  }
  process.kill(process.pid, 'SIGTERM');
}

/** Optional unattended mode: check every N hours and apply when possible. */
export function startAutoUpdater() {
  if (!config.update.auto) return { stop() {} };
  let stopped = false;
  const run = async () => {
    if (stopped || state.phase === 'updating' || state.phase === 'checking') return;
    try {
      const status = await checkForUpdates();
      if (status.canApply && !status.error && status.available && !status.dirty) {
        pushLog('Mise à jour automatique déclenchée');
        await startUpdate();
      }
    } catch (error) {
      console.error('[noyau] auto-update :', error.message);
    }
  };
  const timer = setInterval(run, config.update.checkHours * 60 * 60 * 1000);
  timer.unref?.();
  const initial = setTimeout(run, 30_000);
  initial.unref?.();
  return {
    stop() {
      stopped = true;
      clearInterval(timer);
      clearTimeout(initial);
    },
  };
}
