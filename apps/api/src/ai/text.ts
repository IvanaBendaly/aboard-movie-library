const straight = (text: string) =>
  text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Case-sensitive. One-word titles ("Hope") are also everyday words, so they
// count only when quoted or followed by a year.
export function mentions(text: string, title: string) {
  const name = escape(straight(title.trim()));
  const pattern = /\s/.test(title.trim())
    ? `(?<![\\p{L}\\p{N}])${name}(?![\\p{L}\\p{N}])`
    : `(?<=['"*_])${name}(?=['"*_,.:;!?])|(?<![\\p{L}\\p{N}])${name}(?= \\(\\d{4}\\))`;
  return new RegExp(pattern, 'u').test(straight(text));
}
// Whether a question is about a title, in any case. One-word titles must be
// written as they are ("Hope"), since in lower case they are everyday words.
export function asksAbout(text: string, title: string) {
  const name = normalizeTitle(title);
  if (normalizeTitle(text) === name) return true;
  return name.includes(' ')
    ? ` ${normalizeTitle(text)} `.includes(` ${name} `)
    : new RegExp(
        `(?<![\\p{L}\\p{N}])${escape(title.trim())}(?![\\p{L}\\p{N}])`,
        'u',
      ).test(text);
}
// True when text names a film the viewer may not see. A visible title that
// contains a hidden one ("The Bride!" / "The Bride") is not a match.
export function namesHidden(text: string, hidden: string[], visible: string[]) {
  return hidden.some((title) => {
    if (!mentions(text, title)) return false;
    let rest = straight(text);
    for (const longer of visible)
      if (longer.includes(title)) rest = rest.replaceAll(straight(longer), ' ');
    return mentions(rest, title);
  });
}
export const normalizeTitle = (title: string) =>
  title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^(the|a|an) (?=.)/, '');
// Share of letter pairs two titles have in common, from 0 to 1.
export function similarity(a: string, b: string) {
  const pairs = (text: string) => {
    const value = normalizeTitle(text);
    return Array.from({ length: Math.max(0, value.length - 1) }, (_, i) =>
      value.slice(i, i + 2),
    );
  };
  if (normalizeTitle(a) === normalizeTitle(b)) return 1;
  const left = pairs(a),
    right = pairs(b);
  const total = left.length + right.length;
  const shared = left.filter((pair) => {
    const at = right.indexOf(pair);
    if (at >= 0) right.splice(at, 1);
    return at >= 0;
  });
  return total ? (2 * shared.length) / total : 0;
}
