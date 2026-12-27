import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogSchema, courseLessonSchema } from '@lingvohero/contracts';
import seed from '../../../content/seed.json';
import {
  courseCards,
  DEFAULT_TIER_STARS,
  reconcileCourseAccess,
  resumableSession,
  tierCards,
} from './catalog';
import { learn, newLearningState, restoreLearningState } from './course';

test('sets unlock per language; progress and earned access survive catalog changes', () => {
  const catalog = catalogSchema.parse(seed.catalog);
  const first = catalog.courses[0];
  catalog.courses.push({
    ...first,
    id: 'en-next',
    lessons: [{ ...first.lessons[0], id: 'next-lesson' }],
  });
  catalog.languages.push({ code: 'de', title: 'Deutsch', direction: 'ltr' });
  catalog.courses.push({
    ...first,
    id: 'de-first',
    language: 'de',
    lessons: [{ ...first.lessons[0], id: 'de-lesson' }],
  });
  let state = reconcileCourseAccess(catalog, newLearningState(), 0);
  assert.deepEqual(
    courseCards(catalog, state, 'en', 0).map((c) => c.unlocked),
    [true, false],
  );
  assert.equal(courseCards(catalog, state, 'de', 0)[0].unlocked, true);
  for (const l of first.lessons.slice(0, -1))
    state.progress[l.id] = { bestStars: 1, completedVersion: 1 };
  assert.equal(courseCards(catalog, state, 'en', 0)[1].unlocked, false);
  state.progress[first.lessons.at(-1)!.id] = { bestStars: 1, completedVersion: 1 };
  state = reconcileCourseAccess(catalog, state, 0);
  assert.equal(courseCards(catalog, state, 'en', 0)[1].unlocked, true);
  first.lessons.push({ ...first.lessons[0], id: 'new-required-lesson' });
  catalog.courses.unshift({
    ...first,
    id: 'inserted',
    lessons: [{ ...first.lessons[0], id: 'inserted-lesson' }],
  });
  const restored = restoreLearningState(JSON.parse(JSON.stringify(state)))!;
  assert.equal(
    courseCards(catalog, restored, 'en', 0).find((c) => c.course.id === 'en-next')!.unlocked,
    true,
  );
  assert.equal(
    courseCards(catalog, restored, 'en', 0).find((c) => c.course.id === first.id)!.complete,
    true,
  );
  assert.equal(
    reconcileCourseAccess(catalog, reconcileCourseAccess(catalog, restored, 0), 0).unlockedCourseIds
      ?.length,
    4,
  );
  const legacy = newLearningState();
  legacy.progress['next-lesson'] = { bestStars: 1, completedVersion: 1 };
  assert.equal(
    courseCards(catalog, legacy, 'en', 0).find((c) => c.course.id === 'en-next')!.unlocked,
    true,
  );
});

test('catalog previews cannot collide with published sets or reference another language', () => {
  const catalog = structuredClone(seed.catalog);
  catalog.previews[0].id = catalog.courses[0].id;
  assert.equal(catalogSchema.safeParse(catalog).success, false);
  catalog.previews[0].id = 'upcoming';
  catalog.previews[0].language = 'unknown';
  assert.equal(catalogSchema.safeParse(catalog).success, false);
});

test('a session on an outdated lesson version is not offered for resuming', () => {
  const catalog = catalogSchema.parse(seed.catalog);
  const lesson = courseLessonSchema.parse(seed.lessons[0]);
  const started = learn(newLearningState(), { type: 'start', lesson });
  assert.equal(resumableSession(started, catalog), started.session);
  const republished = structuredClone(catalog);
  republished.courses[0].lessons[0].version = lesson.version + 1;
  assert.equal(resumableSession(started, republished), null);
  const unlisted = structuredClone(catalog);
  unlisted.courses[0].lessons = unlisted.courses[0].lessons.slice(1);
  assert.equal(resumableSession(started, unlisted), started.session);
  assert.equal(resumableSession(newLearningState(), catalog), null);
});

test('a challenge, review or «Закрепление» of republished lessons is not resumed either', () => {
  const catalog = catalogSchema.parse(seed.catalog);
  const { id: courseId, lessons } = catalog.courses[0];
  const source = { lessonId: lessons[1].id, version: lessons[1].version };
  const session = learn(newLearningState(), {
    type: 'start',
    lesson: courseLessonSchema.parse(seed.lessons[0]),
  }).session!;
  const word = { ...source, wordId: 'fox' };
  const made = {
    boss: { boss: { courseId, seed: 's', lessons: [source] } },
    review: { review: { seed: 's', words: [word] } },
    checkpoint: {
      checkpoint: {
        id: 'checkpoint-x',
        seed: 's',
        words: [{ ...word, courseId }],
        tasks: [],
        sentences: [],
      },
    },
    'checkpoint sentences': {
      checkpoint: {
        id: 'checkpoint-x',
        seed: 's',
        words: [],
        tasks: [],
        sentences: [{ ...source, courseId }],
      },
    },
  };
  const republished = structuredClone(catalog);
  republished.courses[0].lessons[1].version += 1;
  for (const [name, from] of Object.entries(made)) {
    // Assembled on the device under an id of its own that no catalog lists.
    const state = {
      ...newLearningState(),
      session: { ...session, lesson: { ...session.lesson, id: 'assembled', version: 1 }, ...from },
    };
    assert.equal(resumableSession(state, catalog), state.session, name);
    assert.equal(resumableSession(state, republished), null, name);
  }
});

test('a set with a star threshold opens by the star total, not by finishing the previous one', () => {
  const catalog = catalogSchema.parse(seed.catalog);
  const first = catalog.courses[0];
  first.unlockStars = 0;
  catalog.courses.push(
    { ...first, id: 'en-cheap', unlockStars: 5, lessons: [{ ...first.lessons[0], id: 'cheap' }] },
    { ...first, id: 'en-dear', unlockStars: 20, lessons: [{ ...first.lessons[0], id: 'dear' }] },
  );
  const state = newLearningState();
  const open = (stars: number) =>
    courseCards(catalog, state, 'en', stars).map((c) => [c.unlocked, c.starsNeeded]);
  // Nothing finished yet: the first set is open, the others wait for stars.
  assert.deepEqual(open(0), [
    [true, 0],
    [false, 5],
    [false, 20],
  ]);
  // Seven stars (say, one lesson played three times) open the second set only.
  assert.deepEqual(open(7), [
    [true, 0],
    [true, 0],
    [false, 13],
  ]);
  // Once opened, a set stays open even if the star total were lower later.
  const reconciled = reconcileCourseAccess(catalog, state, 20);
  assert.deepEqual(
    courseCards(catalog, reconciled, 'en', 0).map((c) => c.unlocked),
    [true, true, true],
  );
});

test('tiers open by stars; the set chain starts again in every tier', () => {
  const catalog = catalogSchema.parse(seed.catalog);
  const first = catalog.courses[0];
  const set = (id: string, tier?: 'advanced' | 'master', unlockStars?: number) => ({
    ...first,
    id,
    tier,
    unlockStars,
    lessons: [{ ...first.lessons[0], id: `${id}-lesson` }],
  });
  // Listed out of order on purpose: the map groups the sets by tier.
  catalog.courses.push(set('adv-1', 'advanced'), set('beg-2'), set('adv-2', 'advanced'));
  const state = newLearningState();
  const ids = (stars: number) =>
    courseCards(catalog, state, 'en', stars).map((c) => [c.course.id, c.unlocked, c.starsNeeded]);
  const threshold = DEFAULT_TIER_STARS.advanced;
  assert.deepEqual(ids(0), [
    [first.id, true, 0],
    ['beg-2', false, 0],
    ['adv-1', false, threshold],
    ['adv-2', false, threshold],
  ]);
  // Enough stars open the tier: its first set opens even though «Новичок» is not finished.
  assert.deepEqual(
    ids(threshold).map(([id, unlocked]) => [id, unlocked]),
    [
      [first.id, true],
      ['beg-2', false],
      ['adv-1', true],
      ['adv-2', false],
    ],
  );
  const tiers = tierCards(catalog, state, 'en', threshold - 15);
  assert.deepEqual(
    tiers.map((t) => [t.tier, t.unlocked, t.starsNeeded, t.soon, t.total]),
    [
      ['beginner', true, 0, false, 2],
      ['advanced', false, 15, false, 2],
      ['master', false, DEFAULT_TIER_STARS.master - threshold + 15, true, 0],
      ['pro', false, DEFAULT_TIER_STARS.pro - threshold + 15, true, 0],
    ],
  );
});

test('a set with its own threshold still waits for its tier; earned access is kept', () => {
  const catalog = catalogSchema.parse(seed.catalog);
  const first = catalog.courses[0];
  catalog.languages.find((l) => l.code === 'en')!.tierStars = { advanced: 10 };
  catalog.courses.push({
    ...first,
    id: 'adv-cheap',
    tier: 'advanced',
    unlockStars: 3,
    lessons: [{ ...first.lessons[0], id: 'adv-cheap-lesson' }],
  });
  const state = newLearningState();
  const card = (stars: number, s = state) =>
    courseCards(catalog, s, 'en', stars).find((c) => c.course.id === 'adv-cheap')!;
  // Three stars meet the set's own threshold, but the tier (the language's 10) is closed.
  assert.deepEqual([card(3).unlocked, card(3).starsNeeded], [false, 7]);
  assert.equal(card(10).unlocked, true);
  // The panel later raises the tier's threshold: a child who got in keeps the set and the tier.
  const reconciled = reconcileCourseAccess(catalog, state, 10);
  catalog.languages.find((l) => l.code === 'en')!.tierStars = { advanced: 500 };
  assert.equal(card(10, reconciled).unlocked, true);
  assert.equal(tierCards(catalog, reconciled, 'en', 10)[1]!.unlocked, true);
});
