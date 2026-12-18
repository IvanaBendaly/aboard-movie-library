import type { Language } from '@frame/contracts';
import { AppError } from '../errors.js';
import { fixedLabel } from './glossary.js';
import type { LocalModels } from './local.js';
// Kept in memory only, so nothing a visitor sends is stored.
const remembered = 20_000;
const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
function split(line: string) {
  const parts: string[] = [];
  for (const { segment } of sentences.segment(line)) {
    // "Dr. Seuss" is one name, not the end of a sentence.
    if (/\b(?:Dr|Mr|Mrs|Ms|St|Jr|vs|No)\.\s*$/.test(parts.at(-1) ?? ''))
      parts.push(parts.pop()! + segment);
    else parts.push(segment);
  }
  return parts.map((part) => part.trim()).filter(Boolean);
}
export function translator(models?: LocalModels) {
  const cache = new Map<string, string>();
  const ready = new Set<Language>();
  async function sentence(text: string, language: Language): Promise<string> {
    // Lists of labels, such as "Funny · Romantic".
    if (text.includes(' · ')) {
      const parts: string[] = [];
      for (const part of text.split(' · '))
        parts.push(await sentence(part, language));
      return parts.join(' · ');
    }
    const key = `${language}:${text}`;
    const before = cache.get(key);
    if (before) return before;
    // Models read capitals as abbreviations.
    const capitals = text.length > 3 && text === text.toUpperCase();
    const plain = capitals
      ? text.charAt(0) + text.slice(1).toLowerCase()
      : text;
    let result =
      fixedLabel(plain, language) ??
      (await models!.translate([plain], language))[0]!.trim();
    if (!/[.!?…]$/.test(plain)) result = result.replace(/[.。]$/, '');
    if (capitals) result = result.toLocaleUpperCase(language);
    if (cache.size >= remembered) cache.delete(cache.keys().next().value!);
    cache.set(key, result || text);
    return result || text;
  }
  // The first request for a language starts a download of about 100 MB. The
  // page asks again until it is done rather than holding a request open.
  async function prepare(language: Language) {
    if (ready.has(language)) return true;
    const load = models!.translate(['Hello'], language).then(() => {
      ready.add(language);
      return true;
    });
    let timer: NodeJS.Timeout | undefined;
    const wait = new Promise<boolean>((done) => {
      timer = setTimeout(() => done(false), 5000);
    });
    // Once the wait is over, a later failure is reported by the next request.
    load.catch(() => undefined);
    return Promise.race([load, wait]).finally(() => clearTimeout(timer));
  }
  return async (texts: string[], language: Language) => {
    const unavailable = () =>
      new AppError(
        503,
        'TRANSLATION_UNAVAILABLE',
        'Translation isn’t available right now. FRAME still works in English.',
      );
    if (!models) throw unavailable();
    try {
      if (!(await prepare(language))) return { ready: false, texts: [] };
      const results: string[] = [];
      for (const text of texts) {
        const lines: string[] = [];
        // Shorter pieces translate better, and long ones would be cut off.
        for (const line of text.split('\n')) {
          const parts: string[] = [];
          for (const segment of split(line))
            parts.push(
              /\p{L}/u.test(segment)
                ? await sentence(segment, language)
                : segment,
            );
          lines.push(parts.join(' '));
        }
        results.push(lines.join('\n'));
      }
      return { ready: true, texts: results };
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'translation_failed',
          errorType: error instanceof Error ? error.name : 'unknown',
        }),
      );
      throw unavailable();
    }
  };
}
