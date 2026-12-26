import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  courseLessonSchema,
  mapExerciseWords,
  releaseSchema,
  type Catalog,
  type CourseLesson,
} from '../../packages/contracts/src';
import { currentExercise, learn, newLearningState } from '../../packages/learning-core/src/course';
import { solveExercise } from '../../packages/learning-core/src/mechanics';
import { publishRelease } from '../../apps/api/src/content';
import { signIn } from './account-helper';
import { solveCurrent } from './helpers';

const API = 'http://localhost:3002';
const seed = releaseSchema.parse(
  JSON.parse(await readFile(new URL('../../content/seed.json', import.meta.url), 'utf8')),
);

/** The store's current release (catalog and every package), to put it back afterwards. */
async function currentRelease() {
  const catalog: Catalog = await (await fetch(`${API}/v1/catalog?schemaVersion=2`)).json();
  const lessons: CourseLesson[] = [];
  for (const ref of catalog.courses.flatMap((c) => c.lessons))
    lessons.push(
      courseLessonSchema.parse(
        await (await fetch(`${API}/v1/lessons/${ref.id}/versions/${ref.version}`)).json(),
      ),
    );
  return { catalog, lessons };
}

/** A finished run of a lesson, as the app would send it. */
function run(lesson: CourseLesson) {
  const id = randomUUID();
  let state = learn(newLearningState(), { type: 'start', lesson, attemptId: id });
  while (!state.session!.finished) {
    const ex = currentExercise(state.session!);
    state = learn(state, { type: 'draft', answer: solveExercise(ex, lesson) });
    state = learn(state, { type: 'answer' });
    state = learn(state, { type: 'next' });
  }
  return { id, lessonId: lesson.id, version: lesson.version, events: state.session!.events! };
}

test('a «Закрепление» after the sets of a tier mixes their words and gives a chest once', async ({
  page,
}) => {
  test.setTimeout(120000);
  const root = resolve('.cache/e2e-content');
  const before = await currentRelease();
  // A second beginner set with words of its own next to the forest.
  const rename = (w: string) => `${w}-2`;
  const source = seed.lessons[0]!;
  const second: CourseLesson = {
    ...structuredClone(source),
    id: 'second-01',
    version: 1,
    title: 'Второй сет',
    texts: undefined,
    words: source.words.map((w) => ({ ...w, id: rename(w.id) })),
    exercises: source.exercises.map((e) => mapExerciseWords(e, rename)),
  };
  const next = structuredClone(before);
  next.catalog.revision += 1;
  next.lessons.push(second);
  const forest = next.catalog.courses.find((c) => c.language === 'en')!;
  next.catalog.courses.push({
    id: 'en-second',
    language: 'en',
    title: 'Второй сет',
    locales: ['ru'],
    lessons: [
      {
        id: second.id,
        version: 1,
        title: second.title,
        exerciseCount: second.exercises.length,
        requiredTypes: [...new Set(second.exercises.map((e) => e.type))],
      },
    ],
  });
  await publishRelease(releaseSchema.parse(next), root);
  try {
    await signIn(page);
    // Both sets finished (sent the way the app sends results).
    const lessons = [
      ...next.lessons.filter((l) => forest.lessons.some((r) => r.id === l.id)),
      second,
    ];
    const synced = await page.request.post(`${API}/v1/account/sync`, {
      headers: { origin: 'http://localhost:8082' },
      data: {
        deviceId: randomUUID(),
        sequence: 1,
        session: null,
        soundEnabled: true,
        attempts: lessons.map(run),
      },
    });
    expect((await synced.json()).rejected).toEqual([]);
    await page.reload();
    const card = page.getByTestId('checkpoint-checkpoint-en-beginner');
    await expect(card).toContainText('Большое закрепление');
    await expect(page.getByTestId('start-checkpoint-en-beginner')).toBeVisible();
    await card.screenshot({ path: 'test-results/checkpoint-card.png' });

    await page.getByTestId('start-checkpoint-en-beginner').click();
    await expect(page.getByText('Слова из разных миров встретились')).toBeVisible();
    const lesson = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('lingvohero.learning.v3:'))!;
      return JSON.parse(localStorage.getItem(key)!).state.session.lesson;
    });
    // Words of both sets in one lesson.
    const ids = lesson.words.map((w: { id: string }) => w.id);
    expect(ids.some((id: string) => id.endsWith('-2'))).toBe(true);
    expect(ids.some((id: string) => !id.endsWith('-2'))).toBe(true);
    let shot = false;
    while (await page.getByTestId('question-counter').isVisible()) {
      if (!shot && (await page.getByText('Что лишнее?').isVisible())) {
        await page.screenshot({ path: 'test-results/checkpoint-odd.png', fullPage: true });
        shot = true;
      }
      await solveCurrent(page);
    }
    await expect(page.getByTestId('checkpoint-chest')).toBeVisible();
    await page.getByTestId('back-to-map').click();
    await expect(card).toContainText('Пройдено!');
  } finally {
    // Later tests expect the store as it was.
    const restored = structuredClone(before);
    restored.catalog.revision = next.catalog.revision + 1;
    await publishRelease(releaseSchema.parse(restored), root);
  }
});
