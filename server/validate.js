import { z } from 'zod';
import { getLanguage, t } from './i18n.js';
import { validationError } from './errors.js';

function translateIssueMessage(message) {
  if (typeof message === 'string' && message.startsWith('validation.')) return t(message);
  return message;
}

export function zodDetails(error) {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: translateIssueMessage(issue.message),
  }));
}

export function parseWith(schema, input) {
  const lang = getLanguage();
  const localeError = z.locales[lang]?.().localeError;
  const result = schema.safeParse(input, localeError ? { error: localeError } : undefined);
  if (!result.success) {
    throw validationError(t('errors.validation'), zodDetails(result.error));
  }
  return result.data;
}

export function parseId(raw, labelKey = 'labels.resource') {
  const value = Number(raw);
  if (!/^\d+$/.test(String(raw)) || !Number.isSafeInteger(value) || value <= 0) {
    throw validationError(t('validation.invalidId', { label: t(labelKey) }), [
      { path: 'id', message: t('validation.positiveInteger') },
    ]);
  }
  return value;
}
