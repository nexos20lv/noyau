import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  LANGUAGE_STORAGE_KEY,
  LOCALES,
  getClientLanguage,
  normalizeLanguage,
  persistLanguage,
  translate,
} from './i18n.js';

const I18nContext = createContext(null);

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => getClientLanguage());

  const setLang = useCallback((next) => {
    const normalized = normalizeLanguage(next);
    if (!normalized) return;
    persistLanguage(normalized);
    setLangState(normalized);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', translate(lang, 'meta.description'));
  }, [lang]);

  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== LANGUAGE_STORAGE_KEY) return;
      const next = normalizeLanguage(event.newValue);
      if (next) setLangState(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const t = useCallback((key, vars) => translate(lang, key, vars), [lang]);
  const value = useMemo(() => ({ lang, setLang, t, locale: LOCALES[lang] }), [lang, setLang, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n must be used inside I18nProvider.');
  return context;
}
