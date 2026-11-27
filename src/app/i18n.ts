import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '../locales/en.json';
import pl from '../locales/pl.json';
import type { Lang } from '../game/types';

const saved = (() => { try { return localStorage.getItem('gt.uiLang'); } catch { return null; } })();
const auto: Lang = navigator.language?.toLowerCase().startsWith('pl') ? 'pl' : 'en';

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, pl: { translation: pl } },
  lng: saved === 'pl' || saved === 'en' ? saved : auto,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnEmptyString: true,
});
document.documentElement.lang = i18n.language;

export function setUiLang(l: Lang) {
  void i18n.changeLanguage(l);
  document.documentElement.lang = l;
  try { localStorage.setItem('gt.uiLang', l); } catch { /* ignore */ }
}
/** Engine-side messages in the table's narration language. */
export function msgFor(lang: Lang) {
  const t = i18n.getFixedT(lang);
  return (key: string, p?: Record<string, string | number>) => t(key, p as Record<string, unknown>) as string;
}
export default i18n;
