import { expect, test } from '@playwright/test';
import { readFile, stat } from 'node:fs/promises';
import {
  memoryCards,
  releaseSchema,
  type Catalog,
  type CourseExercise,
  type CourseLesson,
} from '../../packages/contracts/src';
import { signIn } from './account-helper';
import { solveCurrent } from './helpers';

const seed = releaseSchema.parse(
  JSON.parse(await readFile(new URL('../../content/seed.json', import.meta.url), 'utf8')),
);
const first = seed.lessons[0]!;
const text = (id: string) => first.words.find((w) => w.id === id)!.text;
const translation = (id: string) => first.words.find((w) => w.id === id)!.translation;
const task = { prompt: 'Задание', hint: 'Подсказка' };
const pictures = ['fox', 'bear', 'owl'].map((id) => ({ id, wordId: id }));

/** Every task that has something to read, made of the seed lesson's words. */
const exercises: CourseExercise[] = [
  {
    ...task,
    id: 'pairs',
    type: 'match-pairs',
    wordIds: ['fox', 'bear', 'owl'],
    imageOrder: ['owl', 'fox', 'bear'],
  },
  {
    ...task,
    id: 'memory',
    type: 'memory',
    wordIds: ['fox', 'bear', 'owl'],
    order: memoryCards(['fox', 'bear', 'owl']),
  },
  {
    ...task,
    id: 'find-picture',
    type: 'choice',
    show: [{ view: 'text', wordId: 'fox' }],
    as: 'image',
    options: pictures,
    answerId: 'fox',
  },
  {
    ...task,
    id: 'name-picture',
    type: 'choice',
    show: [{ view: 'image', wordId: 'bear' }],
    as: 'text',
    options: pictures,
    answerId: 'bear',
  },
  {
    ...task,
    id: 'translate',
    type: 'choice',
    show: [{ view: 'translation', wordId: 'owl' }],
    as: 'text',
    options: pictures,
    answerId: 'owl',
  },
  {
    ...task,
    id: 'is-it',
    type: 'choice',
    show: [
      { view: 'image', wordId: 'fox' },
      { view: 'text', wordId: 'bear' },
    ],
    as: 'yes-no',
    options: [{ id: 'yes' }, { id: 'no' }],
    answerId: 'no',
  },
  {
    ...task,
    id: 'first-sound',
    type: 'choice',
    show: [
      { view: 'image', wordId: 'fox' },
      { view: 'audio', wordId: 'fox' },
    ],
    as: 'letter',
    options: [
      { id: 'l1', letter: 'b' },
      { id: 'l2', letter: first.words.find((w) => w.id === 'fox')!.spelling[0]! },
      { id: 'l3', letter: 'z' },
    ],
    answerId: 'l2',
  },
  {
    ...task,
    id: 'gap',
    type: 'fill-gap',
    before: 'I see a',
    after: '.',
    options: pictures.map((p) => ({ ...p, text: p.id })),
    answerId: 'bear',
  },
  {
    ...task,
    id: 'sentence',
    type: 'build-sentence',
    tokens: [
      { id: 't1', text: 'fox', wordId: 'fox' },
      { id: 't2', text: 'see' },
      { id: 't3', text: 'a' },
      { id: 't4', text: 'I' },
      { id: 't5', text: 'owl', wordId: 'owl' },
    ],
    answer: ['I', 'see', 'a', 'fox'],
    audioId: 'fox-audio',
  },
];

/** The first lesson of the published catalog, replaced with the tasks above. */
function published(catalog: Catalog): { catalog: Catalog; lesson: CourseLesson } {
  const next = structuredClone(catalog);
  const course = next.courses.find((c) => c.lessons.some((l) => l.id === first.id))!;
  const ref = course.lessons.find((l) => l.id === first.id)!;
  const { texts: _texts, ...base } = first;
  const lesson = { ...base, version: ref.version + 100, title: ref.title, exercises };
  Object.assign(ref, {
    version: lesson.version,
    exerciseCount: exercises.length,
    requiredTypes: [...new Set(exercises.map((e) => e.type))],
  });
  delete ref.titles;
  delete course.locales;
  next.revision += 1000;
  return { catalog: next, lesson };
}

test('a four-year-old hears the words instead of reading them', async ({ page }) => {
  test.setTimeout(120000);
  await page.route('**/v1/catalog?*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: published(await response.json()).catalog });
  });
  await page.route(`**/v1/lessons/${first.id}/versions/*`, async (route) => {
    const response = await route.fetch({
      url: route
        .request()
        .url()
        .replace(/\/v1\/.*/, '/v1/catalog?schemaVersion=2'),
    });
    await route.fulfill({
      status: 200,
      json: published(await response.json()).lesson,
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  // What sounds: the app plays blobs of the bundled recordings, told apart by their size.
  await page.addInitScript(() => {
    const played: string[] = [];
    Object.assign(window, { played });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      played.push(this.currentSrc || this.src);
      return play.call(this);
    };
  });
  const heard = async (word: string) => {
    const file = new URL(`../../apps/mobile/assets/audio/${word}.wav`, import.meta.url);
    const { size } = await stat(file);
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const last = (window as unknown as { played: string[] }).played.at(-1);
          return last ? (await (await fetch(last)).blob()).size : 0;
        }),
      )
      .toBe(size);
  };
  await signIn(page, undefined, 4);
  await page.getByTestId('start-lesson').click();
  const counter = page.getByTestId('question-counter');
  /** None of these words is written on the screen. */
  const unwritten = async (...words: string[]) => {
    for (const word of words)
      await expect(page.getByText(new RegExp(`(^|\\s)${word}$`, 'i'))).toHaveCount(0);
  };
  const spoken = page.getByTestId('spoken-word');
  const shot = (name: string) =>
    page.screenshot({ path: `test-results/pre-reader-${name}.png`, fullPage: true });

  await expect(counter).toContainText('1');
  await expect(
    page.getByText('Нажми на динамик, послушай слово и найди его картинку.', { exact: true }),
  ).toBeVisible();
  await expect(spoken).toHaveCount(3);
  await unwritten(text('fox'), text('bear'), text('owl'));
  await page.getByTestId('pair-word-bear').click();
  await heard('bear');
  await page.getByTestId('pair-word-fox').click();
  await heard('fox');
  await page.getByTestId('pair-image-fox').click();
  await shot('pairs');
  await solveCurrent(page);

  await expect(counter).toContainText('2');
  await page.getByTestId('card-fox-text').click();
  await heard('fox');
  await expect(spoken).toHaveCount(1);
  await unwritten(text('fox'));
  await shot('memory');
  await page.getByTestId('card-bear-image').click();
  // The cards that did not match turn back before the game is played.
  await expect(spoken).toHaveCount(0);
  await solveCurrent(page);

  await expect(page.getByTestId('play-audio')).toBeVisible();
  await heard('fox');
  await unwritten(text('fox'));
  await shot('find-picture');
  await solveCurrent(page);

  for (const id of ['bear', 'owl']) {
    await expect(spoken).toHaveCount(3);
    await unwritten(text('fox'), text('bear'), text('owl'), translation(id));
    await page.getByTestId('option-fox').click();
    await heard('fox');
    await page.getByTestId(`option-${id}`).click();
    await heard(id);
    if (id === 'bear') await shot('name-picture');
    await solveCurrent(page);
  }

  await expect(page.getByTestId('option-yes')).toBeVisible();
  await expect(page.getByTestId('play-audio')).toBeVisible();
  await heard('bear');
  await unwritten(text('bear'));
  await shot('is-it');
  await solveCurrent(page);

  await expect(page.getByTestId('letter-model')).toHaveText(
    first.words.find((w) => w.id === 'fox')!.spelling,
  );
  await shot('letter');
  await solveCurrent(page);

  // No recording of the sentence: the missing word is said.
  await expect(page.getByTestId('gap-option-bear')).toBeVisible();
  await expect(page.getByTestId('play-audio')).toBeVisible();
  await heard('bear');
  await shot('gap');
  await solveCurrent(page);

  // The sentence from a model: no extra words, and a word out of turn stays out of it.
  await expect(page.getByTestId('word-slot-3')).toBeVisible();
  await expect(page.getByTestId('token-t5')).toHaveCount(0);
  await page.getByTestId('token-t1').click();
  await expect(
    page.getByText('Это другое слово. Найди такое же, как во фразе.', { exact: true }),
  ).toBeVisible();
  await page.getByTestId('token-t4').click();
  await shot('sentence');
  await page.getByRole('button', { name: 'Собрать фразу заново' }).click();
  await solveCurrent(page);
  await expect(page.getByTestId('back-to-map')).toBeVisible();
});
