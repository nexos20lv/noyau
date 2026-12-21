import fr from './translations/fr.js';
import en from './translations/en.js';

export const LANGUAGES = ['fr', 'en'];
export const DEFAULT_LANGUAGE = 'fr';
export const LOCALES = { fr: 'fr-FR', en: 'en-GB' };
export const LANGUAGE_STORAGE_KEY = 'noyau.lang';

const dictionaries = { fr, en };
const pluralRulesCache = {};

export function normalizeLanguage(value) {
  if (typeof value !== 'string') return null;
  const lower = value.trim().toLowerCase();
  if (lower.startsWith('fr')) return 'fr';
  if (lower.startsWith('en')) return 'en';
  return null;
}

/** Pick a supported language from the browser preferences; non-FR/EN browsers fall back to English. */
export function detectBrowserLanguage() {
  if (typeof navigator === 'undefined') return DEFAULT_LANGUAGE;
  const candidates = Array.isArray(navigator.languages) && navigator.languages.length
    ? navigator.languages
    : [navigator.language];
  for (const candidate of candidates) {
    const normalized = normalizeLanguage(candidate);
    if (normalized) return normalized;
  }
  return 'en';
}

export function getClientLanguage() {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  try {
    const stored = normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
    if (stored) return stored;
  } catch {
    // localStorage can be unavailable (private mode, disabled storage).
  }
  return detectBrowserLanguage();
}

export function persistLanguage(lang) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore unavailable storage; the language still applies for this page.
  }
}

export function resolveEntry(dictionary, key) {
  return String(key).split('.').reduce(
    (value, part) => (value && typeof value === 'object' ? value[part] : undefined),
    dictionary,
  );
}

export function translate(lang, key, vars = {}) {
  const safeLang = LANGUAGES.includes(lang) ? lang : DEFAULT_LANGUAGE;
  let entry = resolveEntry(dictionaries[safeLang], key);
  if (entry === undefined) entry = resolveEntry(dictionaries[DEFAULT_LANGUAGE], key);
  if (entry === undefined) return key;
  if (entry && typeof entry === 'object') {
    const rules = pluralRulesCache[safeLang]
      || (pluralRulesCache[safeLang] = new Intl.PluralRules(LOCALES[safeLang]));
    const count = Number(vars.count ?? 0);
    const category = rules.select(count);
    entry = entry[category] ?? entry.other ?? entry.one;
  }
  if (typeof entry === 'function') return entry(vars);
  return String(entry).replace(/\{(\w+)\}/g, (match, name) => (
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
  ));
}
