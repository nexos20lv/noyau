import { db } from '../db.js';
import { config } from '../config.js';
import { AppError } from '../errors.js';
import { t } from '../i18n.js';
import { getProjectById, nowIso, touchProject } from './projects.js';
import { createTask, getTaskById } from './tasks.js';
import { recordActivity } from './activity.js';

const MAX_ITEMS = 50;
const MAX_DETAILS = 3000;

function providerLabel(provider) {
  return t(provider === 'github' ? 'repos.providerGithub' : 'repos.providerGitlab');
}

function repoItemTypeLabel(kind) {
  return kind === 'issue' ? 'issue' : kind === 'pr' ? 'pull request' : 'merge request';
}

function githubHosts() {
  const hosts = new Set(['github.com']);
  try {
    const host = new URL(config.repos.github.apiUrl).hostname.toLowerCase();
    hosts.add(host);
    if (host.startsWith('api.')) hosts.add(host.slice(4));
  } catch {
    // invalid API URL: keep github.com only
  }
  return hosts;
}

function gitlabHosts() {
  const hosts = new Set(['gitlab.com']);
  try {
    hosts.add(new URL(config.repos.gitlab.baseUrl).hostname.toLowerCase());
  } catch {
    // invalid base URL: keep gitlab.com only
  }
  return hosts;
}

/**
 * Parse a project's repoUrl into a provider + repository path.
 * Supports GitHub (owner/repo) and GitLab (group[/subgroup]/repo), including
 * self-hosted hosts derived from GITHUB_API_URL / GITLAB_URL.
 */
export function parseRepoUrl(rawUrl) {
  if (!rawUrl || !String(rawUrl).trim()) {
    throw new AppError(400, 'repo_not_configured', t('repos.notConfigured'));
  }
  let parsed;
  try {
    parsed = new URL(String(rawUrl).trim());
  } catch {
    throw new AppError(400, 'repo_unsupported', t('repos.unsupported', { url: rawUrl }));
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError(400, 'repo_unsupported', t('repos.unsupported', { url: rawUrl }));
  }
  const host = parsed.hostname.toLowerCase();
  let provider = null;
  if (githubHosts().has(host)) provider = 'github';
  else if (gitlabHosts().has(host)) provider = 'gitlab';
  if (!provider) {
    throw new AppError(400, 'repo_unsupported', t('repos.unsupported', { url: rawUrl }));
  }

  const cleanPath = parsed.pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
  if (!cleanPath || cleanPath.includes('/-/') || cleanPath.startsWith('-/')) {
    throw new AppError(400, 'repo_unsupported', t('repos.unsupported', { url: rawUrl }));
  }
  const parts = cleanPath.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || !/^[A-Za-z0-9_.-]+$/.test(part))) {
    throw new AppError(400, 'repo_unsupported', t('repos.unsupported', { url: rawUrl }));
  }
  if (provider === 'github' && parts.length !== 2) {
    throw new AppError(400, 'repo_unsupported', t('repos.unsupported', { url: rawUrl }));
  }
  if (provider === 'gitlab' && parts.length < 2) {
    throw new AppError(400, 'repo_unsupported', t('repos.unsupported', { url: rawUrl }));
  }
  const fullPath = parts.join('/');
  return {
    provider,
    host: parsed.host,
    path: fullPath,
    owner: parts.slice(0, -1).join('/'),
    repo: parts[parts.length - 1],
    webUrl: `${parsed.protocol}//${parsed.host}/${fullPath}`,
  };
}

async function fetchJson(url, { provider, headers = {} } = {}) {
  const label = providerLabel(provider);
  let response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'noyau',
        ...headers,
      },
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new AppError(502, 'repo_unreachable', t('repos.unreachable', { provider: label }));
  }
  if (response.status === 404) return { notFound: true };
  if (!response.ok) {
    throw new AppError(502, 'repo_fetch_failed', t('repos.fetchFailed', { provider: label, status: response.status }));
  }
  try {
    return { data: await response.json() };
  } catch {
    throw new AppError(502, 'repo_fetch_failed', t('repos.fetchFailed', { provider: label, status: response.status }));
  }
}

function githubHeaders() {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (config.repos.github.token) headers.Authorization = `Bearer ${config.repos.github.token}`;
  return headers;
}

function gitlabHeaders() {
  return config.repos.gitlab.token ? { 'PRIVATE-TOKEN': config.repos.gitlab.token } : {};
}

function mapGithubIssue(item) {
  return {
    kind: 'issue',
    number: item.number,
    title: item.title ?? '',
    author: item.user?.login ?? null,
    state: item.state ?? 'open',
    url: item.html_url ?? null,
    labels: Array.isArray(item.labels) ? item.labels.map((label) => (typeof label === 'string' ? label : label?.name)).filter(Boolean) : [],
    comments: item.comments ?? 0,
    createdAt: item.created_at ?? null,
    updatedAt: item.updated_at ?? null,
  };
}

function mapGithubPull(item) {
  return {
    kind: 'pr',
    number: item.number,
    title: item.title ?? '',
    author: item.user?.login ?? null,
    state: item.state ?? 'open',
    url: item.html_url ?? null,
    labels: Array.isArray(item.labels) ? item.labels.map((label) => (typeof label === 'string' ? label : label?.name)).filter(Boolean) : [],
    draft: Boolean(item.draft),
    sourceBranch: item.head?.ref ?? null,
    targetBranch: item.base?.ref ?? null,
    createdAt: item.created_at ?? null,
    updatedAt: item.updated_at ?? null,
  };
}

function mapGitlabIssue(item) {
  return {
    kind: 'issue',
    number: item.iid,
    title: item.title ?? '',
    author: item.author?.username ?? null,
    state: item.state ?? 'opened',
    url: item.web_url ?? null,
    labels: Array.isArray(item.labels) ? item.labels.filter((label) => typeof label === 'string') : [],
    comments: item.user_notes_count ?? 0,
    createdAt: item.created_at ?? null,
    updatedAt: item.updated_at ?? null,
  };
}

function mapGitlabMerge(item) {
  return {
    kind: 'mr',
    number: item.iid,
    title: item.title ?? '',
    author: item.author?.username ?? null,
    state: item.state ?? 'opened',
    url: item.web_url ?? null,
    labels: Array.isArray(item.labels) ? item.labels.filter((label) => typeof label === 'string') : [],
    draft: Boolean(item.draft ?? item.work_in_progress),
    sourceBranch: item.source_branch ?? null,
    targetBranch: item.target_branch ?? null,
    createdAt: item.created_at ?? null,
    updatedAt: item.updated_at ?? null,
  };
}

function githubApiBase(repo) {
  return `${config.repos.github.apiUrl}/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`;
}

function gitlabApiBase(repo) {
  return `${config.repos.gitlab.baseUrl}/api/v4/projects/${encodeURIComponent(repo.path)}`;
}

async function fetchGithubIssues(repo) {
  const result = await fetchJson(`${githubApiBase(repo)}/issues?state=open&per_page=${MAX_ITEMS}&sort=updated`, {
    provider: 'github',
    headers: githubHeaders(),
  });
  if (result.notFound) throw new AppError(404, 'repo_not_found', t('repos.repositoryNotFound', { provider: 'GitHub' }));
  return (result.data ?? [])
    .filter((item) => !item.pull_request)
    .map(mapGithubIssue);
}

async function fetchGithubPulls(repo) {
  const result = await fetchJson(`${githubApiBase(repo)}/pulls?state=open&per_page=${MAX_ITEMS}&sort=updated`, {
    provider: 'github',
    headers: githubHeaders(),
  });
  if (result.notFound) throw new AppError(404, 'repo_not_found', t('repos.repositoryNotFound', { provider: 'GitHub' }));
  return (result.data ?? []).map(mapGithubPull);
}

async function fetchGitlabIssues(repo) {
  const result = await fetchJson(`${gitlabApiBase(repo)}/issues?state=opened&per_page=${MAX_ITEMS}&order_by=updated_at`, {
    provider: 'gitlab',
    headers: gitlabHeaders(),
  });
  if (result.notFound) throw new AppError(404, 'repo_not_found', t('repos.repositoryNotFound', { provider: 'GitLab' }));
  return (result.data ?? []).map(mapGitlabIssue);
}

async function fetchGitlabMerges(repo) {
  const result = await fetchJson(`${gitlabApiBase(repo)}/merge_requests?state=opened&per_page=${MAX_ITEMS}&order_by=updated_at`, {
    provider: 'gitlab',
    headers: gitlabHeaders(),
  });
  if (result.notFound) throw new AppError(404, 'repo_not_found', t('repos.repositoryNotFound', { provider: 'GitLab' }));
  return (result.data ?? []).map(mapGitlabMerge);
}

export async function getRepoOverview(projectId) {
  const project = getProjectById(projectId);
  const repo = parseRepoUrl(project.repoUrl);
  const label = providerLabel(repo.provider);
  const [issues, pullRequests] = repo.provider === 'github'
    ? await Promise.all([fetchGithubIssues(repo), fetchGithubPulls(repo)])
    : await Promise.all([fetchGitlabIssues(repo), fetchGitlabMerges(repo)]);
  return {
    projectId: project.id,
    provider: repo.provider,
    providerLabel: label,
    repository: repo.path,
    host: repo.host,
    webUrl: repo.webUrl,
    tokenConfigured: Boolean(
      repo.provider === 'github' ? config.repos.github.token : config.repos.gitlab.token,
    ),
    issues,
    pullRequests,
  };
}

async function fetchRepoItem(repo, kind, number) {
  const label = providerLabel(repo.provider);
  if (repo.provider === 'github') {
    if (kind === 'mr') throw new AppError(400, 'repo_invalid_item', t('repos.invalidItem', { provider: label }));
    if (kind === 'pr') {
      const result = await fetchJson(`${githubApiBase(repo)}/pulls/${number}`, {
        provider: 'github',
        headers: githubHeaders(),
      });
      if (result.notFound) {
        throw new AppError(404, 'repo_item_not_found', t('repos.notFound', { number, provider: label }));
      }
      return {
        item: mapGithubPull(result.data),
        body: result.data?.body ?? '',
      };
    }
    const result = await fetchJson(`${githubApiBase(repo)}/issues/${number}`, {
      provider: 'github',
      headers: githubHeaders(),
    });
    if (result.notFound) {
      throw new AppError(404, 'repo_item_not_found', t('repos.notFound', { number, provider: label }));
    }
    if (result.data?.pull_request) {
      const pull = await fetchJson(`${githubApiBase(repo)}/pulls/${number}`, {
        provider: 'github',
        headers: githubHeaders(),
      });
      if (pull.notFound) {
        throw new AppError(404, 'repo_item_not_found', t('repos.notFound', { number, provider: label }));
      }
      return { item: mapGithubPull(pull.data), body: pull.data?.body ?? '' };
    }
    return { item: mapGithubIssue(result.data), body: result.data?.body ?? '' };
  }

  if (kind === 'pr') throw new AppError(400, 'repo_invalid_item', t('repos.invalidItem', { provider: label }));
  const endpoint = kind === 'mr' ? 'merge_requests' : 'issues';
  const result = await fetchJson(`${gitlabApiBase(repo)}/${endpoint}/${number}`, {
    provider: 'gitlab',
    headers: gitlabHeaders(),
  });
  if (result.notFound) {
    throw new AppError(404, 'repo_item_not_found', t('repos.notFound', { number, provider: label }));
  }
  return {
    item: kind === 'mr' ? mapGitlabMerge(result.data) : mapGitlabIssue(result.data),
    body: result.data?.description ?? '',
  };
}

function buildTaskDetails(repo, item, body) {
  const label = providerLabel(repo.provider);
  const typeLabel = repoItemTypeLabel(item.kind);
  const header = [
    `Source : ${label} ${typeLabel} #${item.number}`,
    item.author ? `Auteur : ${item.author}` : null,
    item.url ? `Lien : ${item.url}` : null,
  ]
    .filter(Boolean)
    .join('\n');
  const suffix = body && String(body).trim() ? `\n\n${String(body).trim()}` : '';
  return `${header}${suffix}`.slice(0, MAX_DETAILS);
}

export async function createTaskFromRepoItem(projectId, { kind, number }, context = {}) {
  const project = getProjectById(projectId);
  const repo = parseRepoUrl(project.repoUrl);
  const { item, body } = await fetchRepoItem(repo, kind, number);
  // Avoid creating a duplicate task when the same item is clicked twice.
  // instr() is an exact substring match (no LIKE wildcards); requiring both the
  // provider line and the link line avoids matching a task that merely mentions the URL.
  const sourceLine = `Source : ${providerLabel(repo.provider)} ${repoItemTypeLabel(item.kind)} #${item.number}`;
  const linkLine = `Lien : ${item.url || `${repo.webUrl}#${item.number}`}`;
  const existing = db
    .prepare(
      "SELECT id FROM tasks WHERE project_id = ? AND status != 'DONE' AND instr(details, ?) > 0 AND instr(details, ?) > 0 LIMIT 1",
    )
    .get(projectId, sourceLine, linkLine);
  if (existing) {
    return { task: getTaskById(existing.id), item, created: false };
  }
  const title = (item.title || `Issue #${item.number}`).trim().slice(0, 160);
  const task = createTask(
    projectId,
    {
      title,
      details: buildTaskDetails(repo, item, body),
      priority: 'MEDIUM',
      status: 'TODO',
      dueDate: null,
    },
    context,
  );
  return { task, item, created: true };
}

/** Find the project whose repoUrl matches a webhook's repository. */
export function findProjectForRepo(provider, fullPath) {
  if (!fullPath) return null;
  const target = String(fullPath).replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '').toLowerCase();
  const rows = db.prepare('SELECT id, repo_url FROM projects WHERE repo_url IS NOT NULL').all();
  for (const row of rows) {
    try {
      const repo = parseRepoUrl(row.repo_url);
      if (repo.provider === provider && repo.path.toLowerCase() === target) {
        return getProjectById(row.id);
      }
    } catch {
      // ignore projects with unsupported repo URLs
    }
  }
  return null;
}

/** Record a system activity for a pull/merge request event. Never undoable. */
export function recordRepoWebhookActivity({ project, provider, event, number, title, url }) {
  const providerName = provider === 'github' ? 'GitHub' : 'GitLab';
  const timestamp = nowIso();
  touchProject(project.id, timestamp);
  return recordActivity({
    projectId: project.id,
    actor: { type: 'system', name: providerName },
    entityType: 'project',
    entityId: project.id,
    entityLabel: project.name,
    action: 'updated',
    summary: `${providerName} : ${event === 'merged' ? 'fusionnée' : 'ouverte'} #${number} « ${title} »`,
    before: null,
    after: null,
    meta: { repoEvent: { provider, event, number, title, url } },
    undoable: false,
  });
}

