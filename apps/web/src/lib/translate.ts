// Translates the page in place, whatever is on it. The FRAME server does the
// work. Mark anything that must stay as written with translate="no".
import { useEffect, useState } from 'react';
import type { Language } from '@frame/contracts';
import { api } from './api';
const skipped = 'script, style, iframe, textarea, [translate="no"]';
const attributes = ['aria-label', 'placeholder'];
const batchSize = 12;
interface Change {
  source: string;
  shown: string;
}
// The English original of everything changed so far.
const changes = new WeakMap<Node, Map<string, Change>>();
const known = new Map<string, string>();
const keyOf = (language: Language, text: string) => `${language}:${text}`;
// Shows every known translation and returns the texts still missing one.
function update(language: Language | 'en') {
  const missing = new Set<string>();
  const show = (
    node: Node,
    name: string,
    value: string,
    write: (value: string) => void,
  ) => {
    const before = changes.get(node)?.get(name);
    // Anything other than our own translation was put there by the app.
    const source = before?.shown === value ? before.source : value;
    const text = source.trim();
    if (!/\p{L}/u.test(text) || text.length > 5000) return;
    const translated =
      language === 'en' ? text : known.get(keyOf(language, text));
    if (translated === undefined) missing.add(text);
    const shown = source.replace(text, () => translated ?? text);
    if (shown !== value) write(shown);
    if (shown !== source || before) {
      const saved = changes.get(node) ?? new Map<string, Change>();
      changes.set(node, saved.set(name, { source, shown }));
    }
  };
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    (node) =>
      node instanceof Element && node.matches(skipped)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  );
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (node instanceof Text) {
      const text = node;
      show(text, '', text.data, (value) => (text.data = value));
    } else if (node instanceof Element) {
      const element = node;
      for (const name of attributes) {
        const value = element.getAttribute(name);
        if (value)
          show(element, name, value, (next) =>
            element.setAttribute(name, next),
          );
      }
    }
  return [...missing];
}
type Status = 'idle' | 'working' | 'preparing' | 'failed';
function start(language: Language, report: (status: Status) => void) {
  let stopped = false;
  let busy = false;
  let retryAt = 0;
  async function work() {
    busy = true;
    try {
      for (
        let missing = update(language);
        missing.length && !stopped;
        missing = update(language)
      ) {
        let length = 0;
        const texts = missing
          .slice(0, batchSize)
          .filter((text, i) => (length += text.length) < 12_000 || i === 0);
        const result = await api.translate({ language, texts });
        if (stopped) return;
        report(result.ready ? 'working' : 'preparing');
        if (result.ready)
          texts.forEach((text, i) =>
            known.set(keyOf(language, text), result.texts[i] || text),
          );
        else await new Promise((done) => setTimeout(done, 3000));
      }
      if (!stopped) report('idle');
    } catch {
      // The page stays readable in English; try again after a pause.
      retryAt = Date.now() + 30_000;
      if (!stopped) report('failed');
    } finally {
      busy = false;
    }
  }
  const check = () => {
    if (!busy && update(language).length && Date.now() > retryAt) void work();
  };
  const observer = new MutationObserver(check);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributeFilter: attributes,
  });
  check();
  return () => {
    stopped = true;
    observer.disconnect();
  };
}
export function useTranslation(language: Language | 'en') {
  const [status, setStatus] = useState<Status>('idle');
  useEffect(() => {
    setStatus('idle');
    if (language === 'en') {
      update('en');
      return;
    }
    return start(language, setStatus);
  }, [language]);
  return status;
}
