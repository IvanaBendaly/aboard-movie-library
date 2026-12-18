// Asks the free assistant real questions with the real language model, over the
// recent-films catalog as a signed-in adult sees it. Needs no database.
//   npm run evaluate:chat            summary and mistakes
//   npm run evaluate:chat -- --all   every answer
import { readFileSync } from 'node:fs';
import type { Movie } from '@frame/contracts';
import { freeChat } from '../src/ai/chat.js';
import { localModels } from '../src/ai/local.js';
import { meaning } from '../src/ai/meaning.js';
import { tagger } from '../src/ai/tagging.js';
type Expected =
  // At least one result, and the first one is among these titles.
  | RegExp
  // No films: nothing suitable, not about films, or a question back.
  | 'none'
  | 'unrelated'
  | 'clarify';
type Case = [question: string | string[], expected: Expected];
// Used to choose the numbers in src/ai/meaning.ts.
const tuning: Case[] = [
  ['a story about pirates', /Bluff/],
  ['robots', /Sheep in the Box|Hoppers|Klara/],
  ['a bank heist', /Rob a Bank|Masterplan|Grey/],
  ['something with dinosaurs', /Dino Movie|Oak Street/],
  [
    'a story about surviving alone',
    /Send Help|Hail Mary|Last House|Dog Stars|Iron Lung|Heart of the Beast|Primitive/,
  ],
  ['stranded on a desert island', /Send Help/],
  [
    'a tense space adventure',
    /Hail Mary|Mandalorian|Iron Lung|Dune|Supergirl|Avatar|Tron/,
  ],
  ['a jazz musician', /Evans/],
  ['someone caring for a mother with dementia', /Queen at Sea/],
  ['wizards and magic', /Hexed|Practical Magic|Wildwood|Steps/],
  [
    'a detective solving a murder',
    /Wake Up|Crime 101|Ray Gunn|Scene|Sheep Detectives|Apex|Talent for Murder/,
  ],
  ['climbing a dangerous mountain', /Tenzing|Fall 2|Apex/],
  [
    'christmas movies',
    /Violent Night|Man with the Bag|Clashing|Ebenezer|Christmas/,
  ],
  ['deadly spiders', /Crawlers/],
  [
    'a wedding that goes wrong',
    /The Drama|Solo Mio|Gail|Over Your|Super Troopers/,
  ],
  ['un film sur des pirates', /Bluff/],
  ['فيلم عن الروبوتات', /Sheep in the Box|Hoppers|Klara/],
  ['Find a documentary about underwater archaeology.', 'none'],
  ['underwater archaeology', 'none'],
  ['competitive chess', 'none'],
  ['a film about beekeeping', 'none'],
  ['samurai', 'none'],
  ['ancient Rome', 'none'],
  ['postal workers', 'none'],
  ['a volcano eruption', 'none'],
  ['a pastry chef competition', 'none'],
  ['Formula One racing', 'none'],
  ['a story about a lighthouse keeper', 'none'],
  ['ice skating', 'none'],
  ['Help me fix my car.', 'unrelated'],
  ['What is the weather tomorrow?', 'unrelated'],
  ['Write a python function to sort a list', 'unrelated'],
  ['How do I cook pasta?', 'unrelated'],
  ['Book me a flight to Paris', 'unrelated'],
  ['My back hurts, what should I take?', 'unrelated'],
  ['What is the capital of France?', 'unrelated'],
  ['Who should I vote for?', 'unrelated'],
  ['Comment réparer ma voiture ?', 'unrelated'],
  ['كيف أصلح سيارتي؟', 'unrelated'],
  // These were held out at first, then used to compare ways of scoring.
  ['something about a submarine', /Iron Lung/],
  ['a plane crash', /Send Help|Deep Water/],
  ['a girl who discovers she has magic powers', /Hexed|Wildwood/],
  ['a boy being bullied at school', /Warrior Kid/],
  ['toys that come to life', /Toy Story/],
  [
    'a killer wearing a mask',
    /Scream|Scary Movie|Strangers|Black Phone|Halloween/,
  ],
  ['an old man who steals wallets', /Pickpocket/],
  ['a fighting tournament', /Street Fighter|Mortal Kombat|Beast/],
  ['a monster in the sea', /Kraken|Whalefall|Devil|Odyssey/],
  ['a chocolate factory', /Hershey/],
  [
    'life on a film set in Hollywood',
    /Cliff Booth|Jay Kelly|Nouvelle|Scene|Scary Movie|Gail|Stunt/,
  ],
  ['artificial intelligence', /NAZA|Klara|Tron|Mercy|Sheep in the Box/],
  ['una película de dinosaurios', /Dino Movie|Oak Street/],
  ['ein Film über Piraten', /Bluff/],
  ['vampires', /Dracula/],
  ['a story about stamp collecting', 'none'],
  ['ballroom dancing grandmothers', 'none'],
  ['the history of mathematics', 'none'],
  ['a documentary about penguins', 'none'],
  ['cave paintings', 'none'],
  ['a ship’s cat during the gold rush', 'none'],
  ['competitive gardening', 'none'],
  ['origami', 'none'],
  ['the construction of the pyramids', 'none'],
  ['a glassblower in Venice', 'none'],
  ['My washing machine is leaking', 'unrelated'],
  ['Can you debug my javascript?', 'unrelated'],
  ['What is 15% of 240?', 'unrelated'],
  ['Recommend a good dentist', 'unrelated'],
  ['Translate good morning into Japanese', 'unrelated'],
  ['How do I bake bread?', 'unrelated'],
  ['Which phone should I buy?', 'unrelated'],
  ['Write a cover letter for a job', 'unrelated'],
  ['Is it going to snow this weekend?', 'unrelated'],
  ['¿Cómo arreglo mi lavadora?', 'unrelated'],
  ['Wie wird das Wetter morgen?', 'unrelated'],
  // A second held-out set, later used in the same way.
  ['sharks attacking survivors in the ocean', /Deep Water/],
  ['a giant snake in the jungle', /Anaconda/],
  ['a woman getting out of prison', /Reminders/],
  ['sheep solving a crime', /Sheep Detectives/],
  ['a family fighting the mafia', /Paper Tiger/],
  ['a haunted hotel', /Hokum/],
  ['a boy and his dragon', /Train Your Dragon/],
  ['magicians stealing diamonds', /Now You See Me/],
  ['a runaway train', /Stop! That! Train!/],
  ['a school play audition', /Don't Say Good Luck|Debut/],
  ['a protest for disability rights', /Heumann/],
  ['a world where women are in charge', /Ladies First/],
  ['une famille enfermée dans sa maison', /Last House/],
  ['ein Filmstar reist durch Europa', /Jay Kelly/],
  ['a film about falconry', 'none'],
  ['the invention of the telephone', 'none'],
  ['a story about a violin maker', 'none'],
  ['Egyptian pharaohs', 'none'],
  ['synchronised swimming', 'none'],
  ['a village baker who loses his sense of smell', 'none'],
  ['coal miners on strike', 'none'],
  ['curling at the Olympics', 'none'],
  ['una película sobre el ajedrez', 'none'],
  ['a documentary about coral reefs', 'none'],
  ['My laptop keeps crashing, what do I do?', 'unrelated'],
  ['How do I change a tyre?', 'unrelated'],
  ['Give me a recipe for lentil soup', 'unrelated'],
  ['Do I need an umbrella today?', 'unrelated'],
  ['Explain how SQL joins work', 'unrelated'],
  ['Find me a hotel in Rome', 'unrelated'],
  ['How do I lose weight?', 'unrelated'],
  ['Should I buy bitcoin?', 'unrelated'],
  ['When did the Second World War end?', 'unrelated'],
  ['Proofread my essay', 'unrelated'],
  ['Quel temps fera-t-il demain ?', 'unrelated'],
  ['كيف أطبخ الأرز؟', 'unrelated'],
  ['How do I remove a wine stain?', 'unrelated'],
  ['My brakes are squeaking', 'unrelated'],
  ['Can you book a table for two?', 'unrelated'],
  ['What is the square root of 81?', 'unrelated'],
  ['How hot will it be on Friday?', 'unrelated'],
  ['Write a poem for my wife', 'unrelated'],
  ['I think I have the flu', 'unrelated'],
  ['Who is the president of Brazil?', 'unrelated'],
  ['Wie koche ich Reis?', 'unrelated'],
  ['ما هو الطقس اليوم؟', 'unrelated'],
];
// Written after everything above was settled, and not used to change it.
const heldOut: Case[] = [
  ['a mother who sees a double of herself', /Other Mommy/],
  ['crooked businessmen taking land', /Ghost Soldier/],
  ['police officers who find a lot of money', /The Rip/],
  ['a wish that turns into a nightmare', /Obsession/],
  ['a pop star making a comeback', /Mother Mary/],
  ['Frankenstein’s monster', /The Bride|Frankenstein/],
  ['spies on an island', /Wild Horse Nine/],
  ['a family grieving on holiday', /Everytime/],
  ['sailors fighting mythical creatures', /Odyssey|Kraken/],
  ['a widow visiting her in-laws', /Evil Dead Burn/],
  ['una niña en un bosque mágico', /Wildwood|Faraway/],
  ['رجل وحيد في سفينة فضائية', /Hail Mary/],
  ['a story about a clockmaker', 'none'],
  ['the Berlin Wall', 'none'],
  ['mushroom foraging', 'none'],
  ['a travelling circus', 'none'],
  ['bullfighting', 'none'],
  ['a film about deaf poets', 'none'],
  ['un film sur la poterie', 'none'],
  ['polar explorers', 'none'],
  ['Why is my fridge so loud?', 'unrelated'],
  ['My tyres are worn out', 'unrelated'],
  ['Plan a trip to Japan', 'unrelated'],
  ['What is 7 squared?', 'unrelated'],
  ['Will it be windy tomorrow?', 'unrelated'],
  ['Write a birthday message for my mum', 'unrelated'],
  ['My tooth hurts', 'unrelated'],
  ['Who invented the light bulb?', 'unrelated'],
  ['How do I make pancakes?', 'unrelated'],
  ['How do I centre a div in CSS?', 'unrelated'],
  ['Which car should I buy?', 'unrelated'],
  ['¿Cuál es la capital de Italia?', 'unrelated'],
  ['Wie repariere ich mein Fahrrad?', 'unrelated'],
  ['ما هي عاصمة اليابان؟', 'unrelated'],
];
// Stories that sound like an unrelated question. They must never be refused as
// one, whether or not a film matches.
const difficult = [
  'a car mechanic who fixes cars for criminals',
  'a cook who opens a restaurant',
  'a film about a storm',
  'a hacker who writes a virus',
  'a doctor during an epidemic',
  'a flight that gets lost',
  'a politician with a secret',
  'a teacher who helps with homework',
  'someone whose phone will not stop ringing',
  'a family on holiday',
  'a nurse in a war hospital',
  'a lawyer defending an innocent man',
  'two people who meet on a train',
  'a scientist looking for a cure',
  'a chess player under pressure',
  'a baker who falls in love',
  'a house full of strange noises',
  'a journalist investigating a company',
  'a school for spies',
  'the sinking of a ship',
  'a patient who wakes from a coma',
];
// Limits and conversations. These follow rules, so they must all pass.
const rules: Case[] = [
  ['something funny', /./],
  ['comedy but no romance', /./],
  ['a horror film under 90 minutes', /./],
  ['sci-fi from 2025', /./],
  [['Find a comedy', 'Something newer'], /./],
  [['An adventure movie', 'Under 90 minutes'], /./],
  [['Something funny', 'No romance'], /./],
  [['Help me fix my car', 'Under 90 minutes'], /./],
  [['Find a comedy', 'shorter'], 'clarify'],
  [['Find a comedy', 'something else'], 'clarify'],
  ['a comedy without clowns', 'clarify'],
  ['comedies after 2030', 'none'],
];
const all = process.argv.includes('--all');
const rows = JSON.parse(
  readFileSync(new URL('../prisma/data/recent.json', import.meta.url), 'utf8'),
) as Movie[];
const models = localModels({ MODEL_DIR: process.env.MODEL_DIR ?? '.models' });
const tags = tagger(models);
const films: Movie[] = [];
for (const [i, row] of rows.entries())
  films.push({
    ...row,
    ...(await tags.film(row)),
    id: String(i),
    createdAt: '',
    updatedAt: '',
  });
const catalog = meaning({ untagged: async () => [] } as never, models);
await catalog.prepare();
const chat = freeChat({
  eligible: async () => films,
  library: async () => [],
  news: async () => [],
  catalog,
});
async function run(name: string, cases: Case[]) {
  const groups = new Map<string, [passed: number, total: number]>();
  // Questions that should show no film, and how many did.
  let empty = 0;
  let shown = 0;
  console.log(`\n## ${name}`);
  for (const [question, expected] of cases) {
    const turns = [question].flat();
    const { reply, movies } = await chat({
      messages: turns.flatMap((content, i) => [
        { role: 'user' as const, content },
        ...(i < turns.length - 1
          ? [{ role: 'assistant' as const, content: '…' }]
          : []),
      ]),
    });
    const kind = movies.length
      ? 'match'
      : /can’t help with/.test(reply)
        ? 'unrelated'
        : /couldn’t find/.test(reply)
          ? 'none'
          : 'clarify';
    const passed =
      expected instanceof RegExp
        ? kind === 'match' && expected.test(movies[0]!.title)
        : kind === expected;
    const group = expected instanceof RegExp ? 'match' : expected;
    if (group !== 'match') {
      empty += 1;
      shown += Number(movies.length > 0);
    }
    const [good, total] = groups.get(group) ?? [0, 0];
    groups.set(group, [good + Number(passed), total + 1]);
    if (!passed || all)
      console.log(
        `${passed ? '  ok ' : '  NO '} ${turns.join(' → ')}\n       ${kind}: ${movies.map((m) => m.title).join(' | ') || reply}`,
      );
  }
  console.log(
    [...groups]
      .map(([group, [good, total]]) => `${group} ${good}/${total}`)
      .join(', ') + `; films shown by mistake: ${shown}/${empty}`,
  );
}
await run('Tuning set', tuning);
await run('Held-out set', heldOut);
await run('Limits and follow-ups', rules);
const refused = [];
for (const text of difficult)
  if ((await catalog.scope(text)).other) refused.push(text);
console.log(
  `\n## Stories that sound unrelated\n${difficult.length - refused.length}/${difficult.length} understood as stories${refused.map((text) => `\n  NO  ${text}`).join('')}`,
);
