import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseSchema, type Answer, type LearningState } from '@lingvohero/contracts';
import { currentExercise, learn, newLearningState } from './course';
import { solveExercise } from './mechanics';
import {
  addDays,
  dueWords,
  isWeak,
  memoryWords,
  reviewOrder,
  seedMemory,
  updateMemory,
  wordResults,
} from './memory';
import { composeReview } from './review';
import data from '../../../content/seed.json';

const { lessons } = releaseSchema.parse(data);
const lesson = lessons[0]!;
const DAY = '2026-12-26';

/** Plays a whole run; `wrongOn` words get one wrong answer the first time they are asked. */
function play(start: Parameters<typeof learn>[1], wrongOn: string[] = []) {
  let state: LearningState = learn(newLearningState(), start);
  const missed = new Set<string>();
  while (state.session && !state.session.finished) {
    const s = state.session;
    const exercise = currentExercise(s);
    let answer: Answer = solveExercise(exercise, s.lesson);
    if (
      exercise.type === 'listen-and-select' &&
      wrongOn.includes(exercise.wordId) &&
      !missed.has(exercise.wordId)
    ) {
      missed.add(exercise.wordId);
      answer = { choiceId: exercise.choices.find((c) => c !== exercise.wordId)! };
    }
    state = learn(learn(state, { type: 'draft', answer }), { type: 'answer' });
    if (!state.session!.correct) {
      state = learn(state, { type: 'draft', answer: solveExercise(exercise, s.lesson) });
      state = learn(state, { type: 'answer' });
    }
    state = learn(state, { type: 'next' });
  }
  return state.session!;
}

test('addDays counts calendar days across months and years', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays(DAY, 0), DAY);
});

test('a run tells every word it played and whether it went wrong', () => {
  const session = play({ type: 'start', lesson, attemptId: 'a1' }, ['bear']);
  const results = wordResults(session);
  assert.deepEqual(results.map((r) => [r.wordId, r.correct, r.lessonId]).sort(), [
    ['bear', false, lesson.id],
    ['fox', true, lesson.id],
    ['owl', true, lesson.id],
    ['rabbit', true, lesson.id],
  ]);
  // «bear» is asked twice in the lesson (and once more after the mistake): two exercises.
  assert.deepEqual(results.find((r) => r.wordId === 'bear')!.kinds, { 'listen-and-select': 2 });
});

test('boxes climb when a word is due, a mistake sends it back to today', () => {
  const ok = wordResults(play({ type: 'start', lesson, attemptId: 'a1' }));
  let memory = updateMemory({}, ok, DAY);
  assert.deepEqual([memory['en/fox']!.box, memory['en/fox']!.due], [1, addDays(DAY, 1)]);
  // The same lesson again that day: nothing climbs before it is due.
  memory = updateMemory(memory, ok, DAY);
  assert.deepEqual([memory['en/fox']!.box, memory['en/fox']!.seen], [1, 2]);
  // Next day it is due: box 2, three days on.
  memory = updateMemory(memory, ok, addDays(DAY, 1));
  assert.deepEqual([memory['en/fox']!.box, memory['en/fox']!.due], [2, addDays(DAY, 4)]);
  const wrong = wordResults(play({ type: 'start', lesson, attemptId: 'a2' }, ['fox']));
  memory = updateMemory(memory, wrong, addDays(DAY, 2));
  assert.deepEqual(
    [memory['en/fox']!.box, memory['en/fox']!.due, memory['en/fox']!.misses],
    [0, addDays(DAY, 2), 1],
  );
  assert.equal(isWeak(memory['en/fox']!), true);
  assert.equal(memory['en/fox']!.kinds!['listen-and-select'], 8);
});

test('a review updates the words of their own lessons; old progress seeds the memory', () => {
  const seeded = seedMemory({}, [{ lesson, bestStars: 1 }], DAY);
  assert.deepEqual(
    [seeded['en/owl']!.box, seeded['en/owl']!.due, isWeak(seeded['en/owl']!)],
    [0, DAY, true],
  );
  assert.equal(seedMemory({}, [{ lesson, bestStars: 3 }], DAY)['en/owl']!.box, 2);
  const words = lesson.words.map((w) => ({ lessonId: lesson.id, version: 1, wordId: w.id }));
  const reviewLesson = composeReview(
    words.map((w) => ({ lesson, wordId: w.wordId })),
    'seed-r',
  );
  const session = play({
    type: 'start',
    lesson: reviewLesson,
    attemptId: 'r1',
    review: { seed: 'seed-r', words },
  });
  const results = wordResults(session);
  assert.ok(results.length >= 3);
  assert.ok(results.every((r) => r.lessonId === lesson.id));
  const after = updateMemory(seeded, results, DAY);
  // Due today and played without mistakes: up one box.
  assert.ok(results.filter((r) => r.correct).every((r) => after[`en/${r.wordId}`]!.box === 1));
});

test('a review takes due words first, then weak ones; the weak mode only weak ones', () => {
  let memory = seedMemory({}, [{ lesson, bestStars: 3 }], DAY);
  // Owl was missed yesterday, fox is due only later.
  memory = {
    ...memory,
    'en/owl': { ...memory['en/owl']!, box: 0, misses: 2, due: addDays(DAY, -1) },
    'en/fox': { ...memory['en/fox']!, due: addDays(DAY, 5) },
    'he/fox': { ...memory['en/fox']!, lessonId: 'he-lesson' },
  };
  const words = memoryWords(memory, 'en');
  assert.equal(words.length, 4, 'only the language asked for');
  assert.deepEqual(
    dueWords(words, DAY).map((w) => w.wordId),
    ['owl', 'bear', 'rabbit'],
  );
  const order = reviewOrder(words, DAY, 's').map((w) => w.wordId);
  assert.deepEqual(order.slice(0, 3), ['owl', 'bear', 'rabbit']);
  assert.equal(order[3], 'fox');
  assert.deepEqual(
    reviewOrder(words, DAY, 's', true).map((w) => w.wordId),
    ['owl'],
  );
  assert.equal(memoryWords(memory, 'en', new Set(['other'])).length, 0);
});
