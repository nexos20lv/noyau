export const THEME_STORAGE_KEY = 'noyau.theme';
export const THEMES = ['dark', 'light'];

/** Read the saved theme; dark is the default. */
export function getClientTheme() {
  if (typeof window === 'undefined') return 'dark';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (THEMES.includes(stored)) return stored;
  } catch {
    // localStorage can be unavailable (private mode, disabled storage).
  }
  return 'dark';
}

/** Apply a theme to the document, update the browser colour and save the choice. */
export function applyTheme(theme) {
  const next = THEMES.includes(theme) ? theme : 'dark';
  document.documentElement.dataset.theme = next;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', next === 'light' ? '#f2f1ec' : '#0e0e10');
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignore unavailable storage; the theme still applies for this page.
  }
  return next;
}
