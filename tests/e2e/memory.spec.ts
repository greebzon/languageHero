import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { releaseSchema } from '../../packages/contracts/src';
import { signIn } from './account-helper';
import { solve } from './helpers';

const seed = releaseSchema.parse(
  JSON.parse(await readFile(new URL('../../content/seed.json', import.meta.url), 'utf8')),
);

test('a missed word is due today, shows up as tricky and leads the next review', async ({
  page,
}) => {
  // «Сегодня» of the device and of the e2e server (scripts/e2e-api.ts) must be the same day.
  await page.clock.setFixedTime(new Date(2026, 8, 18, 12, 0, 0));
  await signIn(page);
  const lesson = seed.lessons[0]!;
  const synced = page.waitForResponse(
    (r) =>
      r.url().endsWith('/v1/account/sync') &&
      (r.request().postDataJSON()?.attempts ?? []).some(
        (a: { lessonId: string }) => a.lessonId === lesson.id,
      ),
  );
  await page.getByTestId('start-lesson').click();
  let missed: (typeof lesson.exercises)[number] | null = null;
  for (const exercise of lesson.exercises) {
    // One wrong answer on «bear», then the right one.
    if (!missed && exercise.type === 'listen-and-select' && exercise.wordId === 'bear') {
      missed = exercise;
      await page.getByTestId(`choice-${exercise.choices.find((c) => c !== 'bear')}`).click();
      await page.getByTestId('check-answer').click();
      await page.getByTestId(`choice-bear`).click();
      await page.getByTestId('check-answer').click();
      await expect(page.getByText('Здорово! Получилось!')).toBeVisible();
      await page.getByTestId('next-question').click();
      continue;
    }
    await solve(page, exercise, lesson);
  }
  // A wrong exercise comes back once at the end of the lesson.
  await solve(page, missed!, lesson);
  await page.getByTestId('back-to-map').click();

  // The server moved the words: «bear» back to box 0 (due today), the others up to box 1.
  const memory = (await (await synced).json()).memory;
  expect(memory['en/bear']).toMatchObject({ box: 0, misses: 1 });
  expect(memory['en/fox']).toMatchObject({ box: 1, misses: 0 });

  await expect(page.getByTestId('review-due')).toContainText('Пора повторить 1 слово');
  await page.getByTestId('review-card').screenshot({ path: 'test-results/memory-review-card.png' });

  // The words tab tells how well each word is known and keeps the tricky ones apart.
  await page.getByRole('tab', { name: 'Слова' }).click();
  await expect(page.getByTestId('strength-1').first()).toBeVisible();
  await page.getByTestId('words-weak').click();
  await expect(page.getByTestId('words-weak')).toContainText('Трудные · 1');
  await expect(page.getByTestId('strength-0')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/memory-words.png', fullPage: true });
  await page.getByTestId('review-weak-words').click();
  await expect(page.getByText('Повторим слова, которые уже знакомы!')).toBeVisible();
  const review = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('lingvohero.learning.v3:'))!;
    return JSON.parse(localStorage.getItem(key)!).state.session.review;
  });
  // The tricky word comes first; one weak word is too few, the others fill the review up.
  expect(review.words[0].wordId).toBe('bear');
  expect(review.words.length).toBeGreaterThanOrEqual(3);
});
