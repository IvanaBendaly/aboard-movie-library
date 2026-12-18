// Display choices. They are kept in this browser only, not in the account.
import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { languageSchema } from '@frame/contracts';
const settingsSchema = z.object({
  language: z.enum(['en', ...languageSchema.options]).catch('en'),
  theme: z.enum(['dark', 'light', 'system']).catch('dark'),
  text: z.enum(['normal', 'large', 'larger']).catch('normal'),
  contrast: z.boolean().catch(false),
  calm: z.boolean().catch(false),
  previews: z.boolean().catch(true),
  sound: z.boolean().catch(true),
  volume: z.number().min(5).max(100).catch(50),
});
export type Settings = z.infer<typeof settingsSchema>;
const key = 'frame-settings';
const listeners = new Set<() => void>();
const prefers = (query: string) => !!window.matchMedia?.(query).matches;
function load() {
  try {
    return settingsSchema.parse(JSON.parse(localStorage.getItem(key) ?? '{}'));
  } catch {
    return settingsSchema.parse({});
  }
}
let settings = load();
function apply() {
  const root = document.documentElement;
  root.lang = settings.language;
  root.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
  root.dataset.theme = isLight() ? 'light' : 'dark';
  root.dataset.text = settings.text;
  root.dataset.contrast = String(settings.contrast);
  root.dataset.calm = String(settings.calm);
}
export const isLight = () =>
  settings.theme === 'light' ||
  (settings.theme === 'system' && prefers('(prefers-color-scheme: light)'));
export function changeSettings(changes: Partial<Settings>) {
  settings = { ...settings, ...changes };
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {
    /* Without storage the choice lasts until the page is closed. */
  }
  apply();
  for (const listener of listeners) listener();
}
export const useSettings = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => settings,
  );
export const prefersCalm = () =>
  settings.calm || prefers('(prefers-reduced-motion: reduce)');
// Touch screens and people who prefer less motion get no previews.
export const wantsPreviews = () =>
  settings.previews &&
  !settings.calm &&
  prefers('(hover: hover) and (prefers-reduced-motion: no-preference)');
apply();
window
  .matchMedia?.('(prefers-color-scheme: light)')
  .addEventListener('change', () => changeSettings({}));
