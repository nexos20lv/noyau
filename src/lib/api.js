import { getClientLanguage, translate } from './i18n.js';

let csrfToken = '';

export function setCsrfToken(value) {
  csrfToken = value || '';
}

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export async function api(path, { method = 'GET', body, signal } = {}) {
  const lang = getClientLanguage();
  const headers = { Accept: 'application/json', 'Accept-Language': lang };
  const upperMethod = method.toUpperCase();
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (!SAFE_METHODS.has(upperMethod) && csrfToken) headers['X-CSRF-Token'] = csrfToken;

  let response;
  try {
    response = await fetch(path, {
      method: upperMethod,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError(0, 'network_error', translate(lang, 'errors.network'));
  }

  let payload = null;
  if (response.status !== 204) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const detail = payload?.error;
    throw new ApiError(
      response.status,
      detail?.code || 'http_error',
      detail?.message || translate(lang, 'errors.requestFailed'),
      detail?.details,
    );
  }
  return payload?.data ?? null;
}

export async function apiBlob(path) {
  const lang = getClientLanguage();
  let response;
  try {
    response = await fetch(path, {
      headers: { Accept: 'application/json', 'Accept-Language': lang },
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'network_error', translate(lang, 'errors.network'));
  }
  if (!response.ok) {
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    const detail = payload?.error;
    throw new ApiError(
      response.status,
      detail?.code || 'http_error',
      detail?.message || translate(lang, 'errors.requestFailed'),
      detail?.details,
    );
  }
  const disposition = response.headers.get('content-disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  return { blob: await response.blob(), filename: match?.[1] || 'noyau-export.json' };
}

export function describeError(error) {
  if (error instanceof ApiError) {
    const details = Array.isArray(error.details)
      ? error.details.map((item) => item.message).filter(Boolean)
      : [];
    if (details.length) return `${error.message} ${details.join(' ')}`;
    return error.message;
  }
  if (error?.message) return error.message;
  return translate(getClientLanguage(), 'errors.unexpected');
}

export function isAuthError(error) {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}
