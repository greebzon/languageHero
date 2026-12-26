import {
  choicePresetOf,
  exerciseWords,
  memoryKey,
  WORD_BOX_MAX,
  type CourseExercise,
  type CourseLesson,
  type LearningState,
  type WordMemory,
  type WordMemoryEntry,
} from '@lingvohero/contracts';
import { currentExercise, learn, newLearningState } from './course';
import { seeded } from './mechanics/adapt';

/*
 * «Умное повторение»: spaced repetition per word (Leitner boxes). A word played without a
 * mistake moves up a box once it is due; a mistake sends it back to box 0, due at once. Pure
 * rules: the server applies them to verified attempts, the app to lessons not synced yet.
 */

/** Days until a word of each box is due again (box 0: the same day). */
export const BOX_INTERVALS = [0, 1, 3, 7, 14, 30] as const;

type Session = NonNullable<LearningState['session']>;

/** `YYYY-MM-DD` plus `n` calendar days. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The mechanic a word was played in, for `WordMemoryEntry.kinds`. */
export function kindOf(exercise: CourseExercise): string {
  return exercise.type === 'choice'
    ? `choice:${choicePresetOf(exercise) ?? 'custom'}`
    : exercise.type;
}

export type WordResult = {
  language: string;
  wordId: string;
  /** The lesson the word comes from; unknown for a set's challenge (the memory keeps its own). */
  lessonId?: string;
  version?: number;
  /** No mistake on any exercise with this word during the run. */
  correct: boolean;
  /** Exercises per mechanic that played the word (a repeated exercise counts once). */
  kinds: Record<string, number>;
};

/**
 * What one run says about its words: the session's answers are replayed through `learn`, so
 * the exercise behind every answer is the one the child saw (age easing included).
 */
export function wordResults(session: Session): WordResult[] {
  // Words of a review or a «Закрепление» say which lesson they come from.
  const sources = new Map(
    [...(session.review?.words ?? []), ...(session.checkpoint?.words ?? [])].map((w) => [
      w.wordId,
      { lessonId: w.lessonId, version: w.version },
    ]),
  );
  const own =
    session.review || session.boss || session.checkpoint
      ? undefined
      : { lessonId: session.lesson.id, version: session.lesson.version };
  let state = learn(newLearningState(), {
    type: 'start',
    lesson: session.lesson,
    attemptId: session.attemptId,
    difficulty: session.difficulty,
    review: session.review,
    boss: session.boss,
    checkpoint: session.checkpoint,
  });
  const missed = new Set<string>();
  const played = new Map<string, Record<string, number>>();
  const counted = new Set<number>();
  for (const event of session.events ?? []) {
    const s = state.session;
    if (!s || s.finished) break;
    if (event.type === 'next') {
      state = learn(state, { type: 'next' });
      continue;
    }
    const exercise = currentExercise(s);
    const words = exerciseWords(exercise);
    // The lesson's own exercise (a wrong one comes back at the end of the queue).
    const source = s.queue[s.exerciseIndex]!;
    if (!counted.has(source)) {
      counted.add(source);
      for (const word of words) {
        const kinds = played.get(word) ?? {};
        kinds[kindOf(exercise)] = (kinds[kindOf(exercise)] ?? 0) + 1;
        played.set(word, kinds);
      }
    }
    const next = learn(learn(state, { type: 'draft', answer: event.answer }), { type: 'answer' });
    if ((next.session?.mistakes ?? 0) > s.mistakes) for (const word of words) missed.add(word);
    state = next;
  }
  return [...played].map(([wordId, kinds]) => ({
    language: session.lesson.language,
    wordId,
    ...(own ?? sources.get(wordId) ?? {}),
    correct: !missed.has(wordId),
    kinds,
  }));
}

/** The memory after a run played on `day`. Words without a known lesson are left alone. */
export function updateMemory(memory: WordMemory, results: WordResult[], day: string): WordMemory {
  const next = { ...memory };
  for (const r of results) {
    const key = memoryKey(r.language, r.wordId);
    const old = next[key];
    const lessonId = r.lessonId ?? old?.lessonId;
    const version = r.version ?? old?.version;
    if (!lessonId || !version) continue;
    // Played before it was due: the word is fine, but it does not climb (five lessons of one
    // set in a day are not five days of remembering).
    const early = !!old && r.correct && old.due > day;
    const box = !r.correct ? 0 : !old ? 1 : early ? old.box : Math.min(WORD_BOX_MAX, old.box + 1);
    const kinds = { ...old?.kinds };
    for (const [kind, n] of Object.entries(r.kinds)) kinds[kind] = (kinds[kind] ?? 0) + n;
    next[key] = {
      lessonId,
      version,
      box,
      due: early ? old.due : addDays(day, BOX_INTERVALS[box]!),
      last: day,
      seen: (old?.seen ?? 0) + 1,
      misses: (old?.misses ?? 0) + (r.correct ? 0 : 1),
      kinds,
    };
  }
  return next;
}

/**
 * Memory for words learned before it existed: every word of the finished lessons gets a box by
 * the lesson's best stars (1★ → 0, 2★ → 1, 3★ → 2) and is due on `day`. Known words stay.
 */
export function seedMemory(
  memory: WordMemory,
  lessons: { lesson: CourseLesson; bestStars: number }[],
  day: string,
): WordMemory {
  const next = { ...memory };
  for (const { lesson, bestStars } of lessons)
    for (const word of lesson.words) {
      const key = memoryKey(lesson.language, word.id);
      if (next[key]) continue;
      next[key] = {
        lessonId: lesson.id,
        version: lesson.version,
        box: Math.max(0, Math.min(2, bestStars - 1)),
        due: day,
        last: day,
        seen: 1,
        misses: bestStars <= 1 ? 1 : 0,
        kinds: {},
      };
    }
  return next;
}

/** A word that keeps slipping: just missed, or missed often and not yet firmly known. */
export const isWeak = (entry: WordMemoryEntry) =>
  entry.box === 0 || (entry.misses >= 2 && entry.box < 3);

export type MemoryWord = { wordId: string; lessonId: string; entry: WordMemoryEntry };

/** The remembered words of a language, optionally only those of the given lessons. */
export function memoryWords(
  memory: WordMemory,
  language: string,
  lessonIds?: ReadonlySet<string>,
): MemoryWord[] {
  const prefix = `${language}/`;
  return Object.entries(memory)
    .filter(
      ([key, entry]) => key.startsWith(prefix) && (!lessonIds || lessonIds.has(entry.lessonId)),
    )
    .map(([key, entry]) => ({ wordId: key.slice(prefix.length), lessonId: entry.lessonId, entry }));
}

/** Words due on `day` (most overdue first, then the weakest). */
export function dueWords(words: MemoryWord[], day: string): MemoryWord[] {
  return words
    .filter((w) => w.entry.due <= day)
    .sort((a, b) => a.entry.due.localeCompare(b.entry.due) || a.entry.box - b.entry.box);
}

/**
 * The order a review takes words in: due ones first, then weak ones, then the rest by chance
 * (deterministic for the seed). `weakOnly` keeps the weak words only.
 */
export function reviewOrder(
  words: MemoryWord[],
  day: string,
  seed: string,
  weakOnly = false,
): MemoryWord[] {
  const pool = weakOnly ? words.filter((w) => isWeak(w.entry)) : words;
  const due = dueWords(pool, day);
  const taken = new Set(due.map((w) => w.wordId));
  const weak = pool.filter((w) => !taken.has(w.wordId) && isWeak(w.entry));
  for (const w of weak) taken.add(w.wordId);
  const rand = seeded(`order:${seed}`);
  const rest = pool
    .filter((w) => !taken.has(w.wordId))
    .map((w) => ({ w, key: rand() }))
    .sort((a, b) => a.key - b.key)
    .map(({ w }) => w);
  return [...due, ...weak, ...rest];
}
