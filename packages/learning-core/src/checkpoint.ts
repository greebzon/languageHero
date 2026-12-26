import {
  CHECKPOINT_LESSON_ID,
  TIERS,
  sentenceKey,
  type Catalog,
  type Checkpoint,
  type CheckpointKind,
  type CourseExercise,
  type CourseLesson,
  type LearningState,
  type Tier,
  type WordMemoryEntry,
} from '@lingvohero/contracts';
import { courseCards } from './catalog';
import { seeded } from './mechanics/adapt';
import { reviewOrder, type MemoryWord } from './memory';
import { composeWordLesson, type Frame } from './review';

/*
 * «Закрепление»: words learned in different sets meet again in mechanics the child saw them in
 * least (spiral learning: a word known only by «find the picture» is not learned yet). It
 * stands after every three sets of a tier and, as «Большое закрепление», at the tier's end.
 * The device plans it from the word memory (`planCheckpoint`); the session carries the plan,
 * so the server rebuilds the same lesson (`composeCheckpoint`) and only checks it is allowed
 * (`checkpointAllowed`). Like a set's challenge, the first pass earns a chest.
 */
export const CHECKPOINT_EVERY = 3;
/** Sets a «Закрепление» mixes words of, words it takes, tasks it gives. */
const GROUPS = 3;
const WORDS = 9;
const TASKS = 10;
/** Where the sentences go: in the middle, when the child is warmed up. */
const SENTENCES_AT = 5;

export type CheckpointSpot = {
  id: string;
  /** Three sets, or the whole tier at its end. */
  kind: 'group' | 'final';
  tier: Tier;
  courseIds: string[];
};

/** Where the «Закрепления» of one tier stand (its sets in map order). */
export function checkpointsOf(language: string, tier: Tier, courseIds: string[]): CheckpointSpot[] {
  if (courseIds.length < 2) return [];
  const spots: CheckpointSpot[] = [];
  // Every three sets, except when they reach the tier's end: the final one covers them then.
  for (let i = CHECKPOINT_EVERY; i < courseIds.length; i += CHECKPOINT_EVERY)
    spots.push({
      id: `checkpoint-${courseIds[i - 1]}`,
      kind: 'group',
      tier,
      courseIds: courseIds.slice(i - CHECKPOINT_EVERY, i),
    });
  spots.push({ id: `checkpoint-${language}-${tier}`, kind: 'final', tier, courseIds });
  return spots;
}

/** Every «Закрепление» of a language: open once all its sets are complete. */
export function checkpointCards(
  catalog: Catalog,
  state: LearningState,
  language: string,
  stars: number,
  passed: Record<string, string> = {},
) {
  const cards = courseCards(catalog, state, language, stars);
  return TIERS.flatMap((tier) => {
    const own = cards.filter((c) => c.tier === tier);
    return checkpointsOf(
      language,
      tier,
      own.map((c) => c.course.id),
    ).map((spot) => {
      const covered = own.filter((c) => spot.courseIds.includes(c.course.id));
      return {
        ...spot,
        /** The set the card stands after on the map. */
        afterCourseId: spot.courseIds.at(-1)!,
        unlocked: covered.every((c) => c.complete),
        done: covered.filter((c) => c.complete).length,
        passed: !!passed[spot.id],
      };
    });
  });
}
export type CheckpointCard = ReturnType<typeof checkpointCards>[number];

/** The memory's name of the mechanic a task plays (`kindOf` in memory.ts). */
const MEMORY_KIND: Record<CheckpointKind, string> = {
  listen: 'listen-and-select',
  'find-picture': 'choice:find-picture',
  'name-picture': 'choice:name-picture',
  pairs: 'match-pairs',
  memory: 'memory',
  'is-it': 'choice:is-it',
  spell: 'build-word',
  catch: 'catch-word',
  'first-sound': 'choice:first-sound',
  'odd-one-out': 'choice:odd-one-out',
};
/** At most this many tasks of one kind. */
const MAX_PER_KIND = 2;

export type CheckpointCandidate = {
  courseId: string;
  lessonId: string;
  version: number;
  wordId: string;
  /** A phrase is not spelled letter by letter. */
  phrase: boolean;
  /** What the child remembers of the word (none: not played since memory exists). */
  entry?: WordMemoryEntry;
};

/**
 * The words and tasks of a «Закрепление»: due and weak words first, from the three sets that
 * hold the most urgent words, in turn so every set is there; each word gets the mechanic it
 * was played in least (never the same mechanic twice in a row, at most two of a kind).
 */
export function planCheckpoint(
  candidates: CheckpointCandidate[],
  day: string,
  seed: string,
): Pick<Checkpoint, 'words' | 'tasks'> | null {
  const rand = seeded(`plan:${seed}`);
  const byId = new Map(candidates.map((c) => [c.wordId, c]));
  // The order of urgency: remembered words by memory, the others after them by chance.
  const remembered: MemoryWord[] = candidates.flatMap((c) =>
    c.entry ? [{ wordId: c.wordId, lessonId: c.lessonId, entry: c.entry }] : [],
  );
  const rest = candidates
    .filter((c) => !c.entry)
    .map((c) => ({ c, key: rand() }))
    .sort((a, b) => a.key - b.key)
    .map(({ c }) => c.wordId);
  const urgency = [...reviewOrder(remembered, day, seed).map((w) => w.wordId), ...rest];
  const groups = [...new Set(urgency.map((w) => byId.get(w)!.courseId))].slice(0, GROUPS);
  const queues = groups.map((g) => urgency.filter((w) => byId.get(w)!.courseId === g));
  const chosen: string[] = [];
  while (chosen.length < WORDS && queues.some((q) => q.length))
    for (const q of queues) if (q.length && chosen.length < WORDS) chosen.push(q.shift()!);
  if (chosen.length < 4 || groups.length < 2) return null;

  const groupSize = (g: string) => chosen.filter((w) => byId.get(w)!.courseId === g).length;
  const used = new Map<CheckpointKind, number>();
  const tasks: Checkpoint['tasks'] = [];
  // «Что лишнее?» is what mixing sets is for: it goes first among equally fresh mechanics.
  const preference: CheckpointKind[] = [
    'odd-one-out',
    ...shuffle(
      MEMORY_KINDS.filter((k) => k !== 'odd-one-out'),
      rand,
    ),
  ];
  for (let i = 0; i < TASKS; i += 1) {
    const wordId = chosen[i % chosen.length]!;
    const word = byId.get(wordId)!;
    const allowed = preference.filter(
      (kind) =>
        (used.get(kind) ?? 0) < MAX_PER_KIND &&
        kind !== tasks.at(-1)?.kind &&
        !(word.phrase && (kind === 'spell' || kind === 'first-sound')) &&
        !(kind === 'odd-one-out' && !groups.some((g) => g !== word.courseId && groupSize(g) >= 3)),
    );
    const seen = (kind: CheckpointKind) => word.entry?.kinds?.[MEMORY_KIND[kind]] ?? 0;
    const kind = allowed.reduce((best, k) => (seen(k) < seen(best) ? k : best), allowed[0]!);
    used.set(kind, (used.get(kind) ?? 0) + 1);
    tasks.push({ kind, wordId });
  }
  return {
    words: chosen.map((w) => {
      const { courseId, lessonId, version } = byId.get(w)!;
      return { courseId, lessonId, version, wordId: w };
    }),
    tasks,
  };
}
const MEMORY_KINDS = Object.keys(MEMORY_KIND) as CheckpointKind[];

const FRAMES: Record<'ru' | 'en' | 'he', Frame> = {
  ru: {
    title: 'Закрепление',
    intro: 'Слова из разных миров встретились в новых заданиях. Вспомним их!',
    completionTitle: 'Закрепление пройдено!',
    completionMessage: 'Теперь эти слова знакомы тебе с разных сторон. Так держать!',
  },
  en: {
    title: 'Practice round',
    intro: 'Words from different worlds meet in new tasks. Let’s remember them!',
    completionTitle: 'Practice round complete!',
    completionMessage: 'Now you know these words from every side. Keep it up!',
  },
  he: {
    title: 'חיזוק',
    intro: 'מילים מעולמות שונים נפגשות במשימות חדשות. בואו ניזכר בהן!',
    completionTitle: 'החיזוק הושלם!',
    completionMessage: 'עכשיו המילים האלה מוכרות מכל הכיוונים. ממשיכים כך!',
  },
};
const GAP_TEXTS = {
  ru: ['Вставь пропущенное слово', 'Послушай фразу целиком'],
  en: ['Fill in the missing word', 'Listen to the whole phrase'],
  he: ['משלימים את המילה החסרה', 'מקשיבים למשפט כולו'],
} as const;

/**
 * The «Закрепление» lesson: its tasks over the chosen words (with the lessons they come from)
 * and, from the sets' sentence lessons, a phrase to build and a phrase with a gap for each
 * age group. The same input always gives the same lesson.
 */
export function composeCheckpoint(
  entries: { lesson: CourseLesson; courseId: string; wordId: string }[],
  tasks: Checkpoint['tasks'],
  sentenceLessons: CourseLesson[],
  seed: string,
): CourseLesson {
  const rand = seeded(`sentences:${seed}`);
  const courseOf = new Map(entries.map((e) => [e.wordId, e.courseId]));
  const words = new Map(
    entries.map((e) => [e.wordId, e.lesson.words.find((w) => w.id === e.wordId)!]),
  );
  const exercises: CourseExercise[] = [];
  const media: CourseLesson['media'] = [];
  const texts: Partial<Record<'en' | 'he', Record<string, { prompt: string; hint: string }>>> = {};
  for (const band of ['6-7', '8-9'] as const) {
    const sources = sentenceLessons.flatMap((lesson) =>
      lesson.exercises.flatMap((e) =>
        e.type === 'build-sentence' && (!e.ageBands || e.ageBands.includes(band))
          ? [{ lesson, exercise: e }]
          : [],
      ),
    );
    if (!sources.length) continue;
    const picked = shuffle(sources, rand);
    // A phrase to build: its tiles keep a picture only for words of this lesson.
    const built = picked[0]!;
    const buildId = `${CHECKPOINT_LESSON_ID}-sentence-${band}`;
    exercises.push({
      ...built.exercise,
      id: buildId,
      ageBands: [band],
      tokens: built.exercise.tokens.map(({ wordId, ...t }) =>
        wordId && words.has(wordId) ? { ...t, wordId } : t,
      ),
      audioId: `${buildId}-audio`,
    });
    media.push({
      ...built.lesson.media.find((m) => m.id === built.exercise.audioId)!,
      id: `${buildId}-audio`,
    });
    for (const locale of ['en', 'he'] as const) {
      const translated = built.lesson.texts?.[locale]?.exercises?.[built.exercise.id];
      if (translated) (texts[locale] ??= {})[buildId] = translated;
    }
    // Another phrase (the same one if there is no other) with a gap where a known word was.
    const gapped = picked[1] ?? built;
    const answer = gapped.exercise.answer;
    const known = answer.flatMap((text, i) => {
      const token = gapped.exercise.tokens.find(
        (t) => t.wordId && sentenceKey(t.text) === sentenceKey(text),
      );
      return token ? [{ i, wordId: token.wordId! }] : [];
    });
    const gap = known.length ? known[Math.floor(rand() * known.length)]! : null;
    if (!gap) continue;
    const right = answer[gap.i]!;
    const wrong = shuffle(
      [...words.values()].filter((w) => sentenceKey(w.spelling) !== sentenceKey(right)),
      rand,
    )
      .filter(
        (w, i, all) =>
          all.findIndex((x) => sentenceKey(x.spelling) === sentenceKey(w.spelling)) === i,
      )
      .slice(0, 2);
    if (!wrong.length) continue;
    const gapId = `${CHECKPOINT_LESSON_ID}-gap-${band}`;
    const options = shuffle(
      [
        { text: right, wordId: words.has(gap.wordId) ? gap.wordId : undefined },
        ...wrong.map((w) => ({ text: w.spelling, wordId: w.id })),
      ],
      rand,
    ).map((o, i) => ({ id: `g${i + 1}`, text: o.text, ...(o.wordId ? { wordId: o.wordId } : {}) }));
    exercises.push({
      id: gapId,
      type: 'fill-gap',
      prompt: GAP_TEXTS.ru[0],
      hint: GAP_TEXTS.ru[1],
      ageBands: [band],
      before: answer.slice(0, gap.i).join(' '),
      after: answer.slice(gap.i + 1).join(' '),
      options,
      answerId: options.find((o) => o.text === right)!.id,
      audioId: `${gapId}-audio`,
    });
    media.push({
      ...gapped.lesson.media.find((m) => m.id === gapped.exercise.audioId)!,
      id: `${gapId}-audio`,
    });
    for (const locale of ['en', 'he'] as const)
      (texts[locale] ??= {})[gapId] = { prompt: GAP_TEXTS[locale][0], hint: GAP_TEXTS[locale][1] };
  }
  return composeWordLesson(
    entries.map(({ lesson, wordId }) => ({ lesson, wordId })),
    seed,
    {
      id: CHECKPOINT_LESSON_ID,
      plan: [],
      tasks,
      groupOf: (wordId) => courseOf.get(wordId) ?? '',
      frame: (locale) => FRAMES[locale],
      extra: { exercises, media, texts },
      extraAt: SENTENCES_AT,
    },
  );
}

/**
 * Whether a «Закрепление» the device sends may be played: it stands on the map of the catalog
 * the child sees, every set it covers is complete, and its words and sentence lessons come
 * from those sets.
 */
export function checkpointAllowed(
  catalog: Catalog,
  state: LearningState,
  stars: number,
  checkpoint: Checkpoint,
): boolean {
  const course = catalog.courses.find((c) => c.id === checkpoint.words[0]?.courseId);
  if (!course) return false;
  const card = checkpointCards(catalog, state, course.language, stars).find(
    (c) => c.id === checkpoint.id,
  );
  if (!card?.unlocked) return false;
  const lessonsOf = (courseId: string) =>
    card.courseIds.includes(courseId)
      ? (catalog.courses.find((c) => c.id === courseId)?.lessons.map((l) => l.id) ?? [])
      : [];
  const ids = checkpoint.words.map((w) => w.wordId);
  return (
    new Set(ids).size === ids.length &&
    [...checkpoint.words, ...checkpoint.sentences].every(
      (ref) => lessonsOf(ref.courseId).includes(ref.lessonId) && !!state.progress[ref.lessonId],
    ) &&
    checkpoint.tasks.every((t) => ids.includes(t.wordId))
  );
}

function shuffle<T>(items: T[], rand: () => number) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
