import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { releaseSchema } from '../../packages/contracts/src';
import { signIn } from './account-helper';
import { solve } from './helpers';

const seed = releaseSchema.parse(
  JSON.parse(await readFile(new URL('../../content/seed.json', import.meta.url), 'utf8')),
);
const ADVANCED = ['en-phrases', 'en-actions'];

/* The e2e store holds one beginner set: the app's catalog is rewritten on the way with two
   «Продвинутый» sets (copies of its card; they stay closed, so no package is needed) and a
   threshold of 3 stars for that tier. */
async function withTiers(page: Page) {
  await page.route('**/v1/catalog?*', async (route) => {
    const response = await route.fetch();
    if (response.status() !== 200) return route.fulfill({ response });
    const catalog = await response.json();
    const first = catalog.courses.find((c: { language: string }) => c.language === 'en');
    for (const id of ADVANCED)
      catalog.courses.push({
        ...first,
        id,
        title: `Продвинутый ${id}`,
        tier: 'advanced',
        lessons: first.lessons.map((l: { id: string }) => ({ ...l, id: `${id}-${l.id}` })),
      });
    catalog.languages.find((l: { code: string }) => l.code === 'en').tierStars = { advanced: 3 };
    // The body changes: the original length and ETag must not travel with it.
    const { 'content-length': _length, etag: _etag, ...headers } = response.headers();
    await route.fulfill({ status: 200, headers, json: catalog });
  });
}

test('sets are grouped by difficulty tier; a tier opens by stars', async ({ page }) => {
  await withTiers(page);
  await signIn(page);
  for (const tier of ['beginner', 'advanced', 'master', 'pro'])
    await expect(page.getByTestId(`tier-${tier}`)).toBeVisible();
  // «Новичок» is shown first: its sets, not the advanced ones.
  await expect(page.getByTestId('tier-beginner')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('course-en-forest')).toBeVisible();
  await expect(page.getByTestId('course-en-phrases')).toHaveCount(0);
  await expect(page.getByTestId('tier-advanced')).toContainText('⭐ 0/3');
  await page.screenshot({ path: 'test-results/tiers-home.png', fullPage: true });

  // A closed tier tells how many stars it needs; its sets wait behind it.
  await page.getByTestId('tier-advanced').click();
  await expect(page.getByTestId('tier-locked')).toContainText('Осталось ⭐ 3');
  await expect(page.getByTestId('course-en-phrases')).toBeVisible();
  await expect(page.getByTestId('locked-en-phrases')).toBeVisible();
  await expect(page.getByTestId('course-en-forest')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/tiers-locked.png', fullPage: true });

  // «Мастер» and «Профи» have no sets yet.
  await page.getByTestId('tier-master').click();
  await expect(page.getByTestId('tier-soon')).toBeVisible();
  await expect(page.getByTestId('tier-pro')).toContainText('Скоро');
  await page.screenshot({ path: 'test-results/tiers-soon.png', fullPage: true });

  // A flawless lesson brings 3 stars: «Продвинутый» opens with a celebration.
  await page.getByTestId('tier-beginner').click();
  const lesson = seed.lessons[0]!;
  await page.getByTestId('start-lesson').click();
  for (const exercise of lesson.exercises) await solve(page, exercise, lesson);
  await page.getByTestId('back-to-map').click();
  await expect(page.getByTestId('tier-opened')).toContainText('Открыт уровень «Продвинутый»!');
  await page.screenshot({ path: 'test-results/tiers-opened.png', fullPage: true });
  await page.getByTestId('tier-opened-ok').click();
  await expect(page.getByTestId('tier-advanced')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('tier-locked')).toHaveCount(0);
  await expect(page.getByTestId('locked-en-phrases')).toHaveCount(0);
  // The choice is remembered, and the celebration is not shown again.
  await page.reload();
  await expect(page.getByTestId('tier-advanced')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('tier-opened')).toHaveCount(0);
});
