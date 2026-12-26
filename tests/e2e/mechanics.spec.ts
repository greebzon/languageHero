import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  courseLessonSchema,
  releaseSchema,
  type Catalog,
  type CourseLesson,
} from '../../packages/contracts/src';
import { publishRelease } from '../../apps/api/src/content';
import { signIn } from './account-helper';
import { solveCurrent } from './helpers';

const API = 'http://localhost:3002';
const seed = releaseSchema.parse(
  JSON.parse(await readFile(new URL('../../content/seed.json', import.meta.url), 'utf8')),
);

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

test('«Какая картинка?», «Ответь Тиму» and «Положи на место» are played in the app', async ({
  page,
}) => {
  test.setTimeout(120000);
  const root = resolve('.cache/e2e-content');
  const before = await currentRelease();
  // A lesson of the two mechanics, with the forest's pictures and recordings as stand-ins.
  const source = seed.lessons[0]!;
  const lesson: CourseLesson = courseLessonSchema.parse({
    ...structuredClone(source),
    id: 'phrases-01',
    version: 1,
    title: 'Фразы',
    texts: undefined,
    exercises: [
      {
        id: 'scene',
        type: 'scene-choice',
        prompt: 'Какая картинка?',
        hint: 'Послушай всю фразу',
        phrase: 'a fox in the forest',
        audioId: 'fox-audio',
        options: ['fox', 'bear', 'owl'].map((w) => ({ id: w, imageId: `${w}-image` })),
        answerId: 'fox',
        wordIds: ['fox'],
      },
      {
        id: 'talk',
        type: 'dialogue',
        prompt: 'Ответь Тиму',
        hint: 'Тим спрашивает про сову',
        question: 'Can an owl fly?',
        audioId: 'owl-audio',
        replies: [
          { id: 'yes', text: 'Yes, it can', audioId: 'owl-audio' },
          { id: 'red', text: 'It is red', audioId: 'fox-audio' },
          { id: 'day', text: 'I am seven', audioId: 'bear-audio' },
        ],
        answerId: 'yes',
        wordIds: ['owl'],
      },
      {
        id: 'place',
        type: 'place-it',
        prompt: 'Положи на место',
        hint: 'Куда просит Тим?',
        instruction: 'Put the fox next to the owl',
        audioId: 'fox-audio',
        sceneImageId: 'owl-image',
        itemImageId: 'fox-image',
        zones: [
          { id: 'z1', box: { x: 0.05, y: 0.55, w: 0.3, h: 0.35 } },
          { id: 'z2', box: { x: 0.65, y: 0.55, w: 0.3, h: 0.35 } },
        ],
        answerId: 'z1',
        wordIds: ['fox'],
      },
    ],
  });
  const next = structuredClone(before);
  next.catalog.revision += 1;
  next.lessons.push(lesson);
  next.catalog.courses.push({
    id: 'en-phrases',
    language: 'en',
    title: 'Фразы',
    locales: ['ru'],
    unlockStars: 0,
    lessons: [
      {
        id: lesson.id,
        version: 1,
        title: lesson.title,
        exerciseCount: 3,
        requiredTypes: ['dialogue', 'place-it', 'scene-choice'],
      },
    ],
  });
  await publishRelease(releaseSchema.parse(next), root);
  try {
    await signIn(page);
    await page.getByTestId('open-en-phrases').first().click();
    await expect(page.getByText('Послушай фразу и найди картинку')).toBeVisible();
    await page.screenshot({ path: 'test-results/mechanic-scene.png', fullPage: true });
    await solveCurrent(page);
    await expect(page.getByText('Can an owl fly?')).toBeVisible();
    await page.getByTestId('reply-red').click();
    await page.screenshot({ path: 'test-results/mechanic-dialogue.png', fullPage: true });
    await solveCurrent(page);
    // The item is dragged onto a place: dropping it chooses that zone.
    await expect(page.getByTestId('place-item')).toBeVisible();
    await page.getByTestId('place-item').dragTo(page.getByTestId('zone-z2'));
    await expect
      .poll(() =>
        page.evaluate(() => {
          const key = Object.keys(localStorage).find((k) =>
            k.startsWith('lingvohero.learning.v3:'),
          )!;
          return JSON.parse(localStorage.getItem(key)!).state.session.draft?.choiceId;
        }),
      )
      .toBe('z2');
    await page.screenshot({ path: 'test-results/mechanic-place.png', fullPage: true });
    await solveCurrent(page);
    await expect(page.getByTestId('back-to-map')).toBeVisible();
  } finally {
    const restored = structuredClone(before);
    restored.catalog.revision = next.catalog.revision + 1;
    await publishRelease(releaseSchema.parse(restored), root);
  }
});
