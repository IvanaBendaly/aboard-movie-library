import type { LocalModels } from '../src/ai/local.js';
// Stands in for the language models: texts that share words are similar, and
// a translation is the text wrapped in its language.
export function fakeModels(): LocalModels & { translated: string[] } {
  const words = new Map<string, number>();
  const translated: string[] = [];
  return {
    translated,
    embed: async (texts) =>
      texts.map((text) => {
        const vector = new Array<number>(2000).fill(0);
        for (const word of text.toLowerCase().match(/\p{L}+/gu) ?? []) {
          if (!words.has(word)) words.set(word, words.size);
          vector[words.get(word)!] = 1;
        }
        const length = Math.hypot(...vector) || 1;
        return vector.map((value) => value / length);
      }),
    translate: async (texts, language) => {
      translated.push(...texts);
      return texts.map((text) => `${language}(${text})`);
    },
  };
}
