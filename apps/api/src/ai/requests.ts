// Reads a chat message for the free assistant: the limits a film must meet, and
// what is left as the story someone describes. These are plain rules rather than
// a model, so a limit is either understood exactly or asked about.
import { languageSchema, type Mood, type Movie } from '@frame/contracts';
import { fixedLabel } from './glossary.js';
import { isFiller } from './tagging.js';
interface Range {
  least?: number;
  most?: number;
  label: string;
}
export type Unclear =
  'runtime' | 'years' | 'exclusion' | 'change' | 'conflict' | 'newest';
export interface Wish {
  // The story described, without limits and filler. Empty if there is none.
  topic: string;
  // A film needs one genre from each group.
  genres: string[][];
  without: string[];
  moods: Mood[];
  withoutMoods: Mood[];
  years?: Range;
  runtime?: Range;
  // Suitable from this age.
  age?: number;
  step?: 'newer' | 'older';
  // "and…", "but…": builds on the message before.
  adds: boolean;
  unclear?: Unclear;
  // Films similar to this one. Set by the chat, not by the rules here.
  like?: Movie;
}
// Lower case without accents or punctuation, with a space at each end, so that
// every pattern below can match whole words in any script.
const plain = (text: string) =>
  ` ${text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[^\p{L}\p{N}.]+/gu, ' ')
    .replace(/\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
const word = (source: string) => new RegExp(`(?<= )(?:${source})(?= )`, 'gu');
const film =
  '(?:movies?|films?|flicks?|stor(?:y|ies)|dramas?|thrillers?|comed(?:y|ies)|adventures?|documentar(?:y|ies))';
// Words for a genre, and the genres any of which will do.
const genreWords: [string, string[]][] = [
  ['comed(?:y|ies)', ['Comedy']],
  ['horrors?', ['Horror']],
  ['romances?|romantic|love stor(?:y|ies)', ['Romance']],
  ['thrillers?', ['Thriller']],
  ['dramas?', ['Drama']],
  ['documentar(?:y|ies)', ['Documentary']],
  ['musicals?', ['Musical']],
  ['animat(?:ed|ions?)|cartoons?|anime', ['Animated']],
  [
    `sci ?fi|science fiction|space(?= (?:${film}|adventures?|opera|epic) )`,
    ['Science Fiction'],
  ],
  ['fantas(?:y|ies)', ['Fantasy']],
  ['action', ['Action']],
  ['adventures?', ['Adventure']],
  ['myster(?:y|ies)|whodunn?its?', ['Mystery']],
  [`crime(?= ${film} )`, ['Crime']],
  ['westerns?', ['Western']],
  ['biograph(?:y|ies|ical)|biopics?', ['Biography']],
  ['historical', ['Historical']],
  [`war(?= ${film} )`, ['War']],
  [`sports?(?= ${film} )`, ['Sports']],
  [
    `family(?= (?:${film}|night|evening|friendly) )|for (?:the|my|our|a) (?:whole )?family`,
    ['Family', 'Animated'],
  ],
];
// After "no", these words can only mean the genre.
const excludedWords: [string, string[]][] = [
  ...genreWords,
  ['war', ['War']],
  ['sports?', ['Sports']],
  ['crime', ['Crime']],
];
// These are as often part of a story ("a family at war"), so they name a genre
// only beside a word such as "film", after "or", or on their own.
const everyday = ['Family', 'War', 'Sports', 'Crime'];
const asGenre = (name: string) =>
  [
    `(?:${name})(?= (?:${film}|filme|peliculas?) )`,
    `(?<= (?:films?|movies?|filme|peliculas?|فيلم|افلام|or|ou|oder|او) (?:d |de |sur )?)(?:${name})`,
    `(?<=^ (?:an? |some )?)(?:${name})(?= $)`,
  ].join('|');
const moodWords: [string, Mood, string?][] = [
  [
    'funn(?:y|ier)|fun|hilarious|humorous|(?:make me )?laugh(?:s|ing)?',
    'Funny',
    'Comedy',
  ],
  [
    'scar(?:y|ier)|creepy|spooky|terrifying|frightening|scare me',
    'Scary',
    'Horror',
  ],
  ['coz(?:y|ier)|cosy|comforting|warm|gentle', 'Cozy'],
  [
    'feel ?good|uplifting|heart ?warming|cheerful|happy|light ?hearted|wholesome',
    'Feel-good',
  ],
  ['exciting|thrilling|fast paced|action packed', 'Exciting'],
  ['adventurous|epic', 'Adventurous'],
  ['tense|suspenseful|suspense|gripping|edge of (?:my|your) seat', 'Tense'],
  ['dark|darker|disturbing|gritty', 'Dark'],
  ['mysterious', 'Mysterious'],
  [
    'sad|emotional|moving(?! (?:to|in|into|out|away|house|home))|touching|tear ?jerkers?|heart ?breaking|make me cry',
    'Moving',
  ],
  ['thought provoking|thoughtful|make me think', 'Thought-provoking'],
  ['inspir(?:ing|ational)|motivational', 'Inspiring'],
  ['magical', 'Magical'],
  ['futuristic', 'Futuristic'],
];
// Limits are read in the languages the interface offers.
const hour = 'hours?|hrs?|h|heures?|horas?|stunden?|ساعات|ساعة';
const minute = 'minutes?|mins?|m|minutos?|minuten|دقيقة|دقايق';
const duration = `(?:(?:\\d+(?:\\.\\d+)?|half an?|an?|one|two|three|une?|una|deux|dos|zwei) ?(?:${hour})(?: and a half| ?(?:and )?\\d{1,2}(?: ?(?:${minute}))?)?|\\d+ ?(?:${minute}))`;
const upTo =
  'no (?:more|longer) than|not (?:more|longer) than|not over|at most|up to|max(?:imum)?(?: of)?|within|hochstens|au plus';
const under =
  'under|less than|shorter than|below|fewer than|moins de|menos de|unter|weniger als|اقل من';
const over =
  'over|more than|longer than|at least|above|plus de|mas de|uber|mehr als|mindestens|اكثر من';
const count: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  deux: 2,
  dos: 2,
  zwei: 2,
};
function minutesIn(text: string) {
  const hours = new RegExp(
    `^(\\d+(?:\\.\\d+)?|\\D+?) ?(?:${hour})(?=\\d| |$)(.*)$`,
    'u',
  ).exec(text);
  if (!hours) return Number(/\d+/.exec(text)![0]);
  const first = hours[1]!;
  const amount =
    Number(first) || (first.startsWith('half') ? 0.5 : (count[first] ?? 1));
  const extra = hours[2]!.includes('half')
    ? 30
    : Number(/\d+/.exec(hours[2]!)?.[0] ?? 0);
  return Math.round(amount * 60 + extra);
}
const year = '(?:19|20)\\d{2}';
const requestFiller = new Set(
  'i m im ive ve want wanna would d like love to watch watching see find show give get recommend recommendation recommendations suggest suggestion suggestions any some something anything movie movies film films flick flicks about please can could you me us good great nice best tonight today looking for in mood with a an the that is s are there have has got one ones and or but also story stories tale tales type kind of sort genre genres need really just maybe evening night weekend do know what which should hello hi hey set on it my make be title titles catalog help only actually instead friendly time thing things stuff from released un une des le la les l du de histoire sur avec je veux cherche quelque chose montre moi el los las una pelicula peliculas historia sobre con quiero busco algo ein eine einen der die das geschichte uber mit ich will mochte suche etwas filme فيلم افلام قصة عن اريد شيء'.split(
    ' ',
  ),
);
const saysNothing = (token: string) =>
  requestFiller.has(token) || isFiller(token) || !/\p{L}/u.test(token);
// The words that carry the story, for checking that a film covers each of them.
export const storyWords = (topic: string) =>
  topic.split(' ').filter((token) => token.length > 2 && !saysNothing(token));
function topicIn(rest: string) {
  const tokens = rest.trim().split(/\s+/);
  if (tokens.every(saysNothing)) return '';
  while (requestFiller.has(tokens[0]!)) tokens.shift();
  while (requestFiller.has(tokens.at(-1)!)) tokens.pop();
  return tokens.join(' ');
}
// Short replies that ask for nothing ("ok and thanks"), in every interface
// language. The first kind found decides the answer.
export type SmallTalk = 'bye' | 'no' | 'thanks' | 'hello' | 'ok';
const smallTalkWords: [SmallTalk, string][] = [
  [
    'bye',
    '(?:good ?|bye )?bye|good night|see (?:you|ya)(?: (?:later|soon))?|that s all|au revoir|adios|hasta luego|tschuss|auf wiedersehen|مع السلامة|وداعا',
  ],
  [
    'no',
    'no(?: (?:thanks|thank you|thx|merci|gracias))?|nope|non(?: merci)?|nein(?: danke)?|لا(?: شكرا)?',
  ],
  [
    'thanks',
    'thank ?(?:you|u)|(?:many )?thanks|thx|ty|cheers|merci(?: beaucoup)?|(?:muchas )?gracias|(?:vielen )?dank(?:e(?: schon)?)?|شكرا(?: جزيلا)?',
  ],
  [
    'hello',
    'hi|hello|hey|good (?:morning|afternoon|evening)|how are you|bonjour|bonsoir|salut|hola|buenos dias|hallo|guten (?:morgen|tag|abend)|مرحبا|اهلا',
  ],
  [
    'ok',
    'ok|okay|okey|k|alright|all right|fine|sure|yes|yeah|yep|good|great|perfect|nice|cool|awesome|amazing|excellent|lovely|got it|i see|sounds good|will do|oui|d accord|parfait|super|si|vale|perfecto|ja|gut|نعم|حسنا|تمام|ممتاز',
  ],
];
const smallTalkFiller =
  'and|but|so|very|really|much|a lot|again|there|that s|it s|you re|you are|the best|for (?:your|the|all (?:your|the)) (?:help|suggestions?|recommendations?|movies?|films?)|et|y|und|و';
export function smallTalk(text: string): SmallTalk | undefined {
  let rest = plain(text);
  if (!rest.trim())
    return /\p{Extended_Pictographic}/u.test(text) ? 'ok' : undefined;
  const remove = (source: string) => {
    const before = rest;
    rest = rest.replace(word(source), ' ').replace(/\s+/g, ' ');
    return rest !== before;
  };
  const kinds = smallTalkWords.filter(([, source]) => remove(source));
  remove(smallTalkFiller);
  return rest.trim() ? undefined : kinds[0]?.[0];
}
// "Ok, thanks! Something scary" asks for "Something scary". A leading "no" stays:
// it may leave something out.
export function withoutSmallTalk(text: string) {
  for (;;) {
    const opening = /^([^,.!?;\n]+)[,.!?;\n]+\s*(?=\S)/u.exec(text);
    const kind = opening && smallTalk(opening[1]!);
    if (!kind || kind === 'no') break;
    text = text.slice(opening[0].length);
  }
  return text.replace(
    /^\s*(?:(?:ok(?:ay)?|thanks|thx|thank you)(?: (?:so|very) much)? +(?!to |for ))+(?=\S)/iu,
    '',
  );
}
const anyOf = (words: [string, ...unknown[]][]) =>
  words.map(([source]) => source).join('|');
// Names a catalog genre in any interface language: "comédie", "رعب".
const named = (genre: string) =>
  [genre, ...languageSchema.options.map((l) => fixedLabel(genre, l))]
    .filter((name) => name !== undefined)
    .map((name) => `${plain(name).trim().replaceAll('.', '\\.')}s?`)
    .join('|');
// `released` is the span of years this viewer can see.
export function readRequest(
  text: string,
  known: string[],
  released: { from: number; to: number },
): Wish {
  const wish: Wish = {
    topic: '',
    genres: [],
    without: [],
    moods: [],
    withoutMoods: [],
    adds: /^ (?:and|but|also|only|just|(?:and |but )?make (?:it|them)) /.test(
      plain(text),
    ),
  };
  let rest = plain(text).replace(/ rom ?coms? /g, ' romantic comedy ');
  // Removes what matches. Returning false from `use` leaves it in place.
  const take = (
    source: string,
    use: (match: string, ...groups: string[]) => unknown = () => undefined,
  ) => {
    let found = false;
    rest = rest
      .replace(word(source), (match, ...groups) => {
        if (use(match, ...(groups as string[])) === false) return match;
        found = true;
        return ' ';
      })
      .replace(/\s+/g, ' ');
    return found;
  };
  const unclear = (reason: Unclear) => {
    wish.unclear ??= reason;
  };
  take(
    '(?:i m |im )?not sure(?: what to (?:watch|see))?|(?:i )?don t (?:know|mind)(?: what to (?:watch|see))?|no (?:idea|preference|problem|thanks)|why not',
  );
  // When a story is set is not when its film came out.
  const setting: string[] = [];
  rest = rest.replace(
    new RegExp(
      `(?<= )(?:set|takes? place|taking place|happens) (?:in|during|around) (?:the )?(?:${year}|(?:19|20)?\\d0 ?s)(?= )`,
      'gu',
    ),
    (match) => `§${setting.push(match) - 1}`,
  );
  // Length
  const runtime = (minutes: number, side: 'least' | 'most', label: string) => {
    if (minutes < 1 || minutes > 360) return false;
    wish.runtime = {
      ...wish.runtime,
      [side]: minutes,
      label: wish.runtime ? `${wish.runtime.label}, ${label}` : label,
    };
    return true;
  };
  // "less than two hours to save the city" is part of a story.
  const length = `(${duration})(?! to )`;
  const atMost = (_: string, d: string) => {
    const n = minutesIn(d);
    return runtime(n, 'most', `${n} minutes or less`);
  };
  const atLeast = (_: string, d: string) => {
    const n = minutesIn(d);
    return runtime(n, 'least', `${n} minutes or more`);
  };
  take(`(?:${upTo}) ${length}`, atMost);
  take(
    `${length} (?:or (?:less|under|shorter)|max(?:imum)?|tops|at most)`,
    atMost,
  );
  take(`${length} or (?:more|longer|over)`, atLeast);
  take(`at least ${length}`, atLeast);
  take(`(?:${under}) ${length}`, (_, d) => {
    const n = minutesIn(d);
    return runtime(n - 1, 'most', `under ${n} minutes`);
  });
  take(`(?:${over}) ${length}`, (_, d) => {
    const n = minutesIn(d);
    return runtime(n + 1, 'least', `over ${n} minutes`);
  });
  // "under 90", where nothing else can be meant.
  rest = rest.replace(
    new RegExp(`(?<= )(?:${under}) (\\d{2,3}) $`, 'u'),
    (match, n) =>
      Number(n) >= 45 && runtime(Number(n) - 1, 'most', `under ${n} minutes`)
        ? ' '
        : match,
  );
  if (
    take(
      'shorter|(?<!no )longer|not too long|short(?= (?:movies?|films?|one) )|(?<=something )(?:short|quick)',
    ) &&
    !wish.runtime
  )
    unclear('runtime');
  // Release years
  const years = (least: number | undefined, most: number | undefined) => {
    const before = wish.years;
    least = Math.max(least ?? 0, before?.least ?? 0) || undefined;
    most = Math.min(most ?? 9999, before?.most ?? 9999);
    if (most === 9999) most = undefined;
    if (least && most && least > most) unclear('conflict');
    wish.years = {
      least,
      most,
      label:
        least === most
          ? `from ${least}`
          : least && most
            ? `from ${least} to ${most}`
            : least
              ? `from ${least} or later`
              : `from ${most} or earlier`,
    };
  };
  take(
    `(?:from |between |de |entre |von )?(${year}) (?:(?:to|and|until|through|a|et|y|bis|or) )?(${year})`,
    (_, a, b) => years(Math.min(+a!, +b!), Math.max(+a!, +b!)),
  );
  take(
    `(?:since|from|starting in|depuis|desde|seit|منذ) (${year}) (?:on|onwards?|and (?:later|newer)|or (?:later|newer))|(${year}) (?:or|and) (?:later|newer|after)|(?:since|depuis|desde|seit|منذ) (${year})`,
    (_, a, b, c) => years(Number(a ?? b ?? c), undefined),
  );
  take(
    `(?:until|up to|no later than) (${year})|(${year}) (?:or|and) (?:earlier|older|before)`,
    (_, a, b) => years(undefined, Number(a ?? b)),
  );
  take(
    `(?:(?:made|released) )?(?:after|newer than|later than|apres|despues de|nach|بعد) (${year})`,
    (_, y) => years(Number(y) + 1, undefined),
  );
  take(
    `(?:(?:made|released) )?(?:before|older than|earlier than|prior to|avant|antes de|vor|قبل) (${year})`,
    (_, y) => years(undefined, Number(y) - 1),
  );
  const now = new Date().getUTCFullYear();
  take('(?:(?:from|in) )?(?:the )?(?:last|past) (\\d{1,2}) years', (_, n) =>
    years(now - Number(n), undefined),
  );
  take('(?:(?:from|in) )?last year', () => years(now - 1, now - 1));
  const thisYear = take('(?:(?:from|in) )?this year', () => years(now, now));
  take(
    '(?<!(?:his|her|their|my) )(?:(?:from|in) )?(?:the )?((?:19|20)?)(\\d)0 ?s',
    (_, century, ten) => {
      const start = Number(
        `${century || (Number(ten) >= 3 ? '19' : '20')}${ten}0`,
      );
      years(start, start + 9);
    },
  );
  let bareYear: number | undefined;
  take(
    `(?:(?:made|released|out|come out|came out) )?(from|in|of|de|von|aus|عام|سنة)? ?(${year})`,
    (match, from, y) => {
      if (/^(?:from|made|released|de|von|aus)/.test(match) || from === 'of')
        years(Number(y), Number(y));
      else bareYear = Number(y);
    },
  );
  if (
    take(
      '(?:the )?(?:newest|latest|most recent|recent|recently released|newer|more recent)',
    )
  )
    wish.step = 'newer';
  if (
    take(
      `what (?:s|is) new|whats new|(?<=(?:something|anything) )new|new(?= (?:movies?|films?|releases?|ones?|stuff|${anyOf(genreWords)}) )`,
    ) &&
    !thisYear
  )
    wish.step = 'newer';
  if (take('(?:something |anything )?older(?= (?:movies?|films?|ones?|$))'))
    wish.step = 'older';
  if (take('old(?= (?:movies?|films?) )|classics?(?= (?:movies?|films?|$))'))
    unclear('years');
  // Who it is for
  take(
    '(?:suitable )?for (?:my |an? |our |the )?(\\d{1,2}) (?:years?|yrs?) olds?',
    (_, n) => {
      wish.age = Number(n);
    },
  );
  take(
    '(?:suitable )?for (?:my |the |our |some |young )?(?:kids?|child(?:ren)?|toddlers?)|(?:kid|child) friendly',
    () => {
      wish.age = Math.min(6, wish.age ?? 6);
    },
  );
  // Exclusions come before genres, or "no romance" would ask for romance.
  const others = known.filter(
    (genre) => !genreWords.some(([, names]) => names[0] === genre),
  );
  const names: [string, string[]][] = [
    ...known.map((g): [string, string[]] => [named(g), [g]]),
    ...others.map((g): [string, string[]] => [plain(g).trim(), [g]]),
  ];
  const terms = `(?:${anyOf(excludedWords)}|${anyOf(moodWords)}|${anyOf(names)})`;
  const no =
    '(?:(?:but|and) )?(?:not|no|non|nothing|without|except(?: for)?|excluding|avoid(?:ing)?|minus|anything but|other than|i hate|hate|don t (?:want|like)|pas de|sans|sin|ohne|keinen?|بدون)';
  const gap =
    '(?: (?:too|any|an?|very|much|really|with|about|that s|that is|thats|so|of|the|want|like))*';
  const exclude = (found: string) => {
    for (const [source, genres] of [...excludedWords, ...names])
      if (word(source).test(` ${found} `)) wish.without.push(genres[0]!);
    for (const [source, mood, genre] of moodWords)
      if (word(source).test(` ${found} `)) {
        wish.withoutMoods.push(mood);
        if (genre) wish.without.push(genre);
      }
  };
  take(
    `${no}${gap} (${terms}(?: (?:or|nor|and no|ou|oder) (?:any )?${terms})*)( and ${terms})?`,
    (_, found, both) => {
      exclude(found!);
      // "no romance and horror": is horror wanted?
      if (both) unclear('exclusion');
    },
  );
  wish.without = [...new Set(wish.without)];
  // Genres. "comedy or drama" accepts either; otherwise a film needs them all.
  const asked = names.map(([source, genres]): [string, string[]] => [
    everyday.includes(genres[0]!) ? asGenre(source) : source,
    genres,
  ]);
  const groupOf = (term: string) => [
    ...new Set(
      [...genreWords, ...asked].flatMap(([source, genres]) =>
        word(source).test(` ${term} `) ? genres : [],
      ),
    ),
  ];
  const wanted = `(?:${anyOf(genreWords)}|${anyOf(asked)})`;
  take(`${wanted}(?: (?:or|ou|oder|او) (?:an? )?${wanted})*`, (match) => {
    // The end of a pattern may look at the next word, which is not in `match`.
    const group = [
      ...new Set(
        match
          .split(/ (?:or|ou|oder|او) (?:an? )?/)
          .flatMap((term) =>
            groupOf(term).length ? groupOf(term) : groupOf(`${term} film`),
          ),
      ),
    ];
    if (group.length) wish.genres.push(group);
  });
  for (const [source, mood] of moodWords)
    take(source, () => {
      if (!wish.moods.includes(mood)) wish.moods.push(mood);
    });
  // An exclusion that names no genre or mood, such as "without clowns". Inside
  // a story ("a world without adults") it is left alone.
  const start = new RegExp(
    `(?<= )(?:(?:but|and) )?(?:no|not|nothing|without|except(?: for)?|excluding|avoid(?:ing)?|don t (?:want|like)|sans|sin|ohne|بدون) (?=\\S)`,
    'u',
  ).exec(rest);
  if (
    start &&
    !topicIn(rest.slice(0, start.index)) &&
    topicIn(rest.slice(start.index + start[0].length - 1))
  ) {
    rest = rest.slice(0, start.index + 1);
    unclear('exclusion');
  }
  if (
    /^ (?:(?:show|give|find) me )?(?:(?:something|anything|some|any|what) )?(?:else|different|better|similar|another(?: one)?|other(?: ones?)?|more(?: (?:like |of )?(?:this|that|these|those|them))?|like (?:this|that|these|those)|no|nope) $/.test(
      rest,
    )
  ) {
    rest = ' ';
    unclear('change');
  }
  // A length without "under" or "over" is a limit only outside a story.
  const bare = new RegExp(`(?<= )${duration}(?= )`, 'gu');
  if (bare.test(rest) && !topicIn(rest.replace(bare, ' '))) {
    rest = rest.replace(bare, ' ');
    unclear('runtime');
  }
  wish.topic = topicIn(
    rest.replace(/§(\d+)/g, (_, i) => setting[Number(i)] ?? ''),
  );
  if (bareYear !== undefined) {
    // "the 1969 moon landing" is probably not asking for a 1969 release.
    if (
      wish.topic &&
      (bareYear < released.from || bareYear > Math.max(released.to, now))
    )
      unclear('years');
    else years(bareYear, bareYear);
  }
  if (
    wish.genres.some((group) => group.every((g) => wish.without.includes(g))) ||
    wish.moods.some((mood) => wish.withoutMoods.includes(mood)) ||
    (wish.runtime?.least ?? 0) > (wish.runtime?.most ?? Infinity)
  )
    unclear('conflict');
  return wish;
}
const limits = (wish: Wish) =>
  !!(
    wish.without.length ||
    wish.withoutMoods.length ||
    wish.years ||
    wish.runtime ||
    wish.step ||
    wish.age !== undefined
  );
export const isEmpty = (wish: Wish) =>
  !wish.topic &&
  !wish.genres.length &&
  !wish.moods.length &&
  !limits(wish) &&
  !wish.like;
// "Under 90 minutes" refines the message before it. "A horror film" replaces
// it, unless it starts with a word such as "and" or "but".
const refines = (wish: Wish) =>
  !wish.like &&
  (wish.adds ||
    (limits(wish) && !wish.topic && !wish.genres.length && !wish.moods.length));
function merge(base: Wish, next: Wish): Wish {
  const without = [...new Set([...base.without, ...next.without])].filter(
    (genre) => !next.genres.some((group) => group.includes(genre)),
  );
  const withoutMoods = [
    ...new Set([...base.withoutMoods, ...next.withoutMoods]),
  ].filter((mood) => !next.moods.includes(mood));
  return {
    ...base,
    topic: [base.topic, next.topic].filter(Boolean).join(' '),
    genres: [...base.genres, ...next.genres].filter(
      (group) => !group.every((genre) => without.includes(genre)),
    ),
    moods: [...new Set([...base.moods, ...next.moods])].filter(
      (mood) => !withoutMoods.includes(mood),
    ),
    without,
    withoutMoods,
    years: next.years ?? base.years,
    runtime: next.runtime ?? base.runtime,
    age: next.age ?? base.age,
    step: next.step,
    unclear: next.unclear,
  };
}
// "Newer" means the newest year there is; "older" means before what was shown.
function settle(wish: Wish, newest: number): Wish {
  if (!wish.step) return wish;
  const { step, ...rest } = wish;
  if (step === 'newer') {
    if ((wish.years?.least ?? 0) >= newest)
      return { ...rest, unclear: wish.unclear ?? 'newest' };
    return {
      ...rest,
      years: { least: newest, most: newest, label: `from ${newest}` },
    };
  }
  const most = (wish.years?.least ?? newest) - 1;
  return { ...rest, years: { most, label: `from ${most} or earlier` } };
}
// Combines a conversation into what the latest message asks for. Earlier
// messages that were unclear are skipped, as they were answered by a question.
export function combine(wishes: Wish[], newest: number): Wish {
  const last = wishes.at(-1)!;
  let base: Wish | undefined;
  for (const wish of wishes.slice(0, -1)) {
    if (wish.unclear || isEmpty(wish)) continue;
    base = settle(base && refines(wish) ? merge(base, wish) : wish, newest);
  }
  return settle(base && refines(last) ? merge(base, last) : last, newest);
}
export const meets = (movie: Movie, wish: Wish) => {
  // Something unknown, such as a missing runtime, cannot meet a limit.
  const within = (value: number | null, range?: Range) =>
    !range ||
    (value !== null &&
      value >= (range.least ?? -Infinity) &&
      value <= (range.most ?? Infinity));
  return (
    wish.genres.every((group) => group.some((g) => movie.genres.includes(g))) &&
    !wish.without.some((g) => movie.genres.includes(g)) &&
    !wish.withoutMoods.some((mood) => movie.moods.includes(mood)) &&
    within(movie.year, wish.years) &&
    within(movie.runtimeMinutes, wish.runtime) &&
    (wish.age === undefined ||
      (movie.minimumAge !== null && movie.minimumAge <= wish.age))
  );
};
// The limits in words, for the reply.
export function describeLimits(wish: Wish) {
  return [
    ...wish.genres.map((group) => group.join(' or ')),
    ...wish.moods,
    ...[
      ...new Set([
        ...wish.without,
        ...wish.withoutMoods.filter(
          (mood) =>
            !moodWords.some(
              ([, name, genre]) =>
                name === mood && genre && wish.without.includes(genre),
            ),
        ),
      ]),
    ].map((name) => `no ${name}`),
    ...(wish.years ? [wish.years.label] : []),
    ...(wish.runtime ? [wish.runtime.label] : []),
    ...(wish.age !== undefined ? [`suitable from age ${wish.age}`] : []),
  ];
}
