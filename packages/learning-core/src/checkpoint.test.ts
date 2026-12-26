import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  catalogSchema,
  courseLessonSchema,
  memoryKey,
  type Catalog,
  type CourseLesson,
  type LearningState,
} from '@lingvohero/contracts';
import { currentExercise, learn, newLearningState } from './course';
import { solveExercise } from './mechanics';
import {
  checkpointAllowed,
  checkpointCards,
  checkpointsOf,
  composeCheckpoint,
  planCheckpoint,
  type CheckpointCandidate,
} from './checkpoint';
import { seedMemory } from './memory';

const store = new URL('../../../content/store/', import.meta.url);
const catalog: Catalog = catalogSchema.parse(
  JSON.parse(readFileSync(new URL('catalog.json', store), 'utf8')),
);
const lessonOf = (id: string, version: number): CourseLesson =>
  courseLessonSchema.parse(
    JSON.parse(readFileSync(new URL(`lessons/${id}/${version}.json`, store), 'utf8')),
  );
const SETS = ['en-colors', 'en-numbers', 'en-family'];
const DAY = '2026-12-26';
/* Three English sets in a row, nothing else: one «Закрепление» covering all three. */
const three: Catalog = {
  ...catalog,
  courses: catalog.courses.filter((c) => SETS.includes(c.id)),
  previews: [],
};
const refs = three.courses.flatMap((c) => c.lessons.map((l) => ({ course: c.id, ...l })));
const lessons = new Map(refs.map((r) => [r.id, lessonOf(r.id, r.version)]));
const finished = (): LearningState => ({
  ...newLearningState(),
  progress: Object.fromEntries(
    refs.map((r) => [r.id, { bestStars: 2, completedVersion: r.version }]),
  ),
});
const candidates = (memory = {} as ReturnType<typeof seedMemory>): CheckpointCandidate[] => [
  ...new Map(
    refs.flatMap((r) =>
      lessons.get(r.id)!.words.map(
        (w) =>
          [
            w.id,
            {
              courseId: r.course,
              lessonId: r.id,
              version: r.version,
              wordId: w.id,
              phrase: w.spelling.includes(' '),
              entry: memory[memoryKey('en', w.id)],
            },
          ] as const,
      ),
    ),
  ).values(),
];
const build = (
  plan: NonNullable<ReturnType<typeof planCheckpoint>>,
  sentences: CourseLesson[] = [],
) =>
  composeCheckpoint(
    plan.words.map((w) => ({
      lesson: lessons.get(w.lessonId)!,
      courseId: w.courseId,
      wordId: w.wordId,
    })),
    plan.tasks,
    sentences,
    'seed-1',
  );
function playThrough(lesson: CourseLesson, ageBand?: '6-7' | '8-9') {
  let state = learn(newLearningState(), {
    type: 'start',
    lesson,
    attemptId: 'x',
    ...(ageBand ? { difficulty: { ageBand } } : {}),
  });
  while (!state.session!.finished) {
    const ex = currentExercise(state.session!);
    state = learn(state, { type: 'draft', answer: solveExercise(ex, state.session!.lesson) });
    state = learn(state, { type: 'answer' });
    assert.equal(state.session!.correct, true, `solvable: ${ex.type}`);
    state = learn(state, { type: 'next' });
  }
}

test('«Закрепления» stand every three sets and at the end of a tier with two sets or more', () => {
  assert.deepEqual(checkpointsOf('en', 'beginner', ['a']), []);
  assert.deepEqual(
    checkpointsOf('en', 'beginner', ['a', 'b', 'c']).map((s) => [s.id, s.courseIds]),
    [['checkpoint-en-beginner', ['a', 'b', 'c']]],
  );
  assert.deepEqual(
    checkpointsOf('en', 'advanced', ['a', 'b', 'c', 'd', 'e', 'f', 'g']).map((s) => [
      s.id,
      s.kind,
      s.courseIds.length,
    ]),
    [
      ['checkpoint-c', 'group', 3],
      ['checkpoint-f', 'group', 3],
      ['checkpoint-en-advanced', 'final', 7],
    ],
  );
  const closed = checkpointCards(three, newLearningState(), 'en', 0);
  assert.deepEqual(
    closed.map((c) => [c.id, c.unlocked, c.done]),
    [['checkpoint-en-beginner', false, 0]],
  );
  assert.equal(checkpointCards(three, finished(), 'en', 0)[0]!.unlocked, true);
  assert.equal(
    checkpointCards(three, finished(), 'en', 0, { 'checkpoint-en-beginner': DAY })[0]!.passed,
    true,
  );
});

test('the plan mixes sets, prefers mechanics a word was seen in least, and the lesson is valid', () => {
  const plan = planCheckpoint(candidates(), DAY, 'seed-1')!;
  assert.ok(plan);
  assert.equal(plan.tasks.length, 10);
  const sets = new Set(plan.words.map((w) => w.courseId));
  assert.equal(sets.size, 3, 'words of every set');
  // Never the same task twice in a row, at most two of a kind.
  plan.tasks.forEach((t, i) => assert.notEqual(t.kind, plan.tasks[i - 1]?.kind));
  for (const kind of new Set(plan.tasks.map((t) => t.kind)))
    assert.ok(plan.tasks.filter((t) => t.kind === kind).length <= 2);
  const lesson = build(plan);
  assert.ok(courseLessonSchema.safeParse(lesson).success, 'a valid lesson');
  assert.deepEqual(build(plan), lesson, 'the same input gives the same lesson');
  playThrough(lesson);
  playThrough(lesson, '6-7');
  // «Что лишнее?»: three pictures of one set and the odd one from another.
  const odd = lesson.exercises.find(
    (e) => e.type === 'choice' && e.as === 'image' && !e.show.length,
  );
  assert.ok(odd, 'a «Что лишнее?» task');
  if (odd?.type === 'choice') {
    const setOf = (w: string) => plan.words.find((x) => x.wordId === w)!.courseId;
    const others = odd.options.filter((o) => o.id !== odd.answerId).map((o) => setOf(o.wordId!));
    assert.equal(new Set(others).size, 1);
    assert.notEqual(others[0], setOf(odd.answerId));
  }

  // A word seen many times in «listen» gets something else.
  const word = plan.tasks[0]!.wordId;
  const memory = seedMemory(
    {},
    [...lessons.values()].map((l) => ({ lesson: l, bestStars: 3 })),
    DAY,
  );
  for (const key of Object.keys(memory))
    memory[key] = {
      ...memory[key]!,
      kinds: { 'listen-and-select': 9, 'choice:find-picture': 9, 'match-pairs': 9 },
    };
  const replanned = planCheckpoint(candidates(memory), DAY, 'seed-1')!;
  assert.ok(
    replanned.tasks.every((t) => !['listen', 'find-picture', 'pairs'].includes(t.kind)),
    `fresh mechanics for ${word}`,
  );
});

test('sentence lessons add a phrase to build and a phrase with a gap for each age group', () => {
  const plan = planCheckpoint(candidates(), DAY, 'seed-1')!;
  const source = lessons.get(plan.words[0]!.lessonId)!;
  const [a, b] = source.words;
  // A sentence lesson of the set: «I see <a>» and «I like <b>», each with its recording.
  const sentence = (id: string, word: typeof a) => ({
    id,
    type: 'build-sentence' as const,
    prompt: 'Собери фразу',
    hint: 'Послушай',
    tokens: [
      { id: 't1', text: 'I' },
      { id: 't2', text: id === 's1' ? 'see' : 'like' },
      { id: 't3', text: word!.spelling, wordId: word!.id },
    ],
    answer: ['I', id === 's1' ? 'see' : 'like', word!.spelling],
    audioId: word!.audioId,
  });
  const sentences: CourseLesson = courseLessonSchema.parse({
    ...source,
    id: 'sentences',
    texts: undefined,
    exercises: [sentence('s1', a), sentence('s2', b)],
  });
  const lesson = build(plan, [sentences]);
  assert.ok(courseLessonSchema.safeParse(lesson).success);
  assert.deepEqual(
    lesson.exercises.filter((e) => e.ageBands).map((e) => `${e.type}:${e.ageBands}`),
    ['build-sentence:6-7', 'fill-gap:6-7', 'build-sentence:8-9', 'fill-gap:8-9'],
  );
  const gap = lesson.exercises.find((e) => e.type === 'fill-gap');
  assert.ok(gap?.type === 'fill-gap' && gap.options.length >= 2);
  playThrough(lesson, '6-7');
  playThrough(lesson, '8-9');
});

test('the server allows a «Закрепление» only of complete sets and their words', () => {
  const plan = planCheckpoint(candidates(), DAY, 'seed-1')!;
  const checkpoint = { id: 'checkpoint-en-beginner', seed: 'seed-1', ...plan, sentences: [] };
  assert.equal(checkpointAllowed(three, finished(), 0, checkpoint), true);
  const unfinished = finished();
  delete unfinished.progress[refs[0]!.id];
  assert.equal(checkpointAllowed(three, unfinished, 0, checkpoint), false);
  assert.equal(
    checkpointAllowed(three, finished(), 0, { ...checkpoint, id: 'checkpoint-en-advanced' }),
    false,
  );
  const foreign = {
    ...checkpoint,
    words: [{ ...plan.words[0]!, lessonId: 'en-animals-01' }, ...plan.words.slice(1)],
  };
  assert.equal(checkpointAllowed(three, finished(), 0, foreign), false);
  assert.equal(
    checkpointAllowed(three, finished(), 0, {
      ...checkpoint,
      tasks: [{ kind: 'listen', wordId: 'nobody' }, ...plan.tasks.slice(1)],
    }),
    false,
  );
});
