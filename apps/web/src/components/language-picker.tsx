import { Globe, LoaderCircle } from 'lucide-react';
import { changeSettings, useSettings, type Settings } from '../lib/settings';
import { useTranslation } from '../lib/translate';
const languages: Record<Settings['language'], string> = {
  en: 'English',
  ar: 'العربية',
  fr: 'Français',
  es: 'Español',
  de: 'Deutsch',
};
export function LanguagePicker() {
  const { language } = useSettings();
  const status = useTranslation(language);
  const busy = status === 'working' || status === 'preparing';
  return (
    <div className="language-picker">
      {busy ? (
        <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />
      ) : (
        <Globe size={15} aria-hidden="true" />
      )}
      <select
        aria-label="Language"
        value={language}
        onChange={(event) =>
          changeSettings({
            language: event.target.value as Settings['language'],
          })
        }
      >
        {Object.entries(languages).map(([value, name]) => (
          <option key={value} value={value} lang={value} translate="no">
            {name}
          </option>
        ))}
      </select>
      {(status === 'preparing' || status === 'failed') && (
        <p role="status" translate="no" className="translation-note">
          {status === 'preparing'
            ? `Getting ${languages[language]} ready. The first time takes a few minutes.`
            : 'Translation isn’t available right now, so some text is in English.'}
        </p>
      )}
    </div>
  );
}
