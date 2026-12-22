export class CliError extends Error {
  constructor(message, { code = 'error', status = null, details = null, exitCode = 1 } = {}) {
    super(message);
    this.name = 'CliError';
    this.code = code;
    this.status = status;
    this.details = details;
    this.exitCode = exitCode;
  }
}

export class UsageError extends CliError {
  constructor(message) {
    super(message, { code: 'usage', exitCode: 2 });
    this.name = 'UsageError';
  }
}

export class NoyauApiError extends CliError {
  constructor(message, { status, code, details } = {}) {
    super(message, { status, code, details, exitCode: 1 });
    this.name = 'NoyauApiError';
  }
}

export function resolveConfig(env = process.env) {
  const rawUrl = String(env.NOYAU_URL || 'http://127.0.0.1:3000').trim().replace(/\/+$/, '');
  let url;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocole');
    if (!parsed.host) throw new Error('hôte');
    url = rawUrl;
  } catch {
    throw new UsageError(`NOYAU_URL invalide : « ${rawUrl} ». Une URL http(s) est attendue.`);
  }
  const key = String(env.NOYAU_API_KEY || env.NOYAU_KEY || '').trim();
  const defaultProject = String(env.NOYAU_PROJECT || '').trim();
  return { url, key, defaultProject };
}

export function requireApiKey(key) {
  if (!key) {
    throw new UsageError('Clé API manquante : définissez NOYAU_API_KEY (ou NOYAU_KEY).');
  }
  return key;
}

function formatDetails(details) {
  if (!details) return '';
  if (Array.isArray(details)) {
    const lines = details
      .map((item) => {
        if (item && typeof item === 'object') {
          const prefix = item.path ? `${item.path} : ` : '';
          return `  - ${prefix}${item.message ?? JSON.stringify(item)}`;
        }
        return `  - ${item}`;
      })
      .filter(Boolean);
    return lines.length ? `\n${lines.join('\n')}` : '';
  }
  if (typeof details === 'object') {
    if (Array.isArray(details.required)) return `\n  scopes requis : ${details.required.join(', ')}`;
    if (Array.isArray(details.requiredAny)) return `\n  un de ces scopes requis : ${details.requiredAny.join(', ')}`;
    if (details.retryAfter !== undefined) return `\n  réessayer dans ${details.retryAfter} s`;
    return `\n  ${JSON.stringify(details)}`;
  }
  return `\n  ${details}`;
}

export function formatError(error) {
  if (error instanceof NoyauApiError) {
    const head = error.status ? `Erreur NOYAU (${error.status}${error.code ? ` ${error.code}` : ''})` : 'Erreur NOYAU';
    return `${head} : ${error.message}${formatDetails(error.details)}`;
  }
  if (error instanceof CliError) return `Erreur : ${error.message}${formatDetails(error.details)}`;
  return `Erreur : ${error?.message || String(error)}`;
}

export class NoyauClient {
  constructor({ url, key, fetchImpl = globalThis.fetch } = {}) {
    this.url = String(url || '').replace(/\/+$/, '');
    this.apiUrl = `${this.url}/api/v1`;
    this.key = key;
    this.fetchImpl = fetchImpl;
  }

  buildUrl(path, query) {
    const suffix = path.startsWith('/') ? path : `/${path}`;
    let url = `${this.apiUrl}${suffix}`;
    if (query && typeof query === 'object') {
      const entries = Object.entries(query).filter(([, value]) => value !== undefined && value !== null && value !== '');
      if (entries.length) {
        const params = new URLSearchParams();
        for (const [name, value] of entries) params.set(name, String(value));
        url += `?${params.toString()}`;
      }
    }
    return url;
  }

  async request(method, path, { query, body } = {}) {
    const key = requireApiKey(this.key);
    const upperMethod = method.toUpperCase();
    const headers = { Accept: 'application/json', Authorization: `Bearer ${key}` };
    let payload;
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    let response;
    try {
      response = await this.fetchImpl(this.buildUrl(path, query), {
        method: upperMethod,
        headers,
        body: payload,
      });
    } catch (error) {
      const reason = error?.cause?.code || error?.message || 'erreur réseau';
      throw new CliError(`Connexion impossible à ${this.url} (${reason}). Vérifiez NOYAU_URL et que le serveur est démarré.`, {
        code: 'network_error',
      });
    }

    const text = await response.text();
    let parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      const detail = parsed?.error;
      throw new NoyauApiError(detail?.message || `La requête a échoué (HTTP ${response.status}).`, {
        status: response.status,
        code: detail?.code || 'http_error',
        details: detail?.details,
      });
    }
    if (parsed && Object.prototype.hasOwnProperty.call(parsed, 'data')) return parsed.data;
    return parsed;
  }

  get(path, query) {
    return this.request('GET', path, { query });
  }

  post(path, body) {
    return this.request('POST', path, { body });
  }

  patch(path, body) {
    return this.request('PATCH', path, { body });
  }

  delete(path) {
    return this.request('DELETE', path);
  }
}
