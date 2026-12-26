import test from 'node:test';
import assert from 'node:assert/strict';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { generationInputSchema, type GenerationInput } from '@lingvohero/contracts';
import { importPublishedContent } from '../admin/import.js';
import { createTestContext } from '../admin/testing.js';
import type { Db } from '../db/client.js';
import { assets, courses, generationTasks, lessons } from '../db/schema.js';
import { FakeProvider } from '../generation/fake-provider.js';
import { buildRelease } from '../publishing/build-release.js';
import { loadBuildInput } from '../publishing/plan.js';
import { cancelJob, claimTask, createJob, jobTasks, recoverLeases, retryTask } from './queue.js';
import { runWorkerOnce, runWorkerUntilIdle } from './runner.js';
import type { StageContext } from './stages.js';
import { isDeepStrictEqual } from 'node:util';
import { provisionalZones } from '../generation/places.js';

const rates = { imageUsd: 0.04, ttsPer1kCharsUsd: 0.015, textPer1kTokensUsd: 0.01 };
const modelConfig = {
  text: 'fake',
  image: 'fake',
  imageQuality: 'low',
  tts: 'fake',
  voice: 'fake',
};

function context(db: Db, storageRoot: string, provider: FakeProvider): StageContext {
  return { db, provider, storageRoot, rates, workerId: 'test-worker' };
}

async function makeCourse(db: Db, id: string) {
  await db.insert(courses).values({ id, languageCode: 'en', title: `Set ${id}` });
}

async function start(
  db: Db,
  courseId: string,
  input: Partial<GenerationInput>,
  key: string = crypto.randomUUID(),
  costLimitUsd = 5,
) {
  return createJob(db, {
    courseId,
    input: generationInputSchema.parse({ topic: 'Зоопарк', totalExercises: 12, ...input }),
    modelConfig,
    idempotencyKey: key,
    requestedBy: null,
    costLimitUsd,
  });
}

/** retry-wait tasks would normally wait for their backoff; tests make them due immediately. */
const dueNow = (db: Db, jobId: string) =>
  db
    .update(generationTasks)
    .set({ nextAttemptAt: sql`now() - interval '1 second'` })
    .where(and(eq(generationTasks.jobId, jobId), eq(generationTasks.status, 'retry-wait')));

async function drain(ctx: StageContext, jobId: string, rounds = 10) {
  for (let i = 0; i < rounds; i += 1) {
    await runWorkerUntilIdle(ctx);
    const job = await ctx.db.query.generationJobs.findFirst({
      where: (j, { eq: e }) => e(j.id, jobId),
    });
    if (job && job.status !== 'running' && job.status !== 'queued') return job;
    await dueNow(ctx.db, jobId);
  }
  return (await ctx.db.query.generationJobs.findFirst({
    where: (j, { eq: e }) => e(j.id, jobId),
  }))!;
}

test('a job runs through every stage and leaves a publishable draft set', async (t) => {
  const ctx0 = await createTestContext(t);
  if (!ctx0) return;
  const { db, contentRoot, storageRoot } = ctx0;
  await importPublishedContent(db, contentRoot);
  await makeCourse(db, 'en-zoo');
  const provider = new FakeProvider();
  const ctx = context(db, storageRoot, provider);
  const { job, created } = await start(db, 'en-zoo', {
    totalExercises: 12,
    targetWords: ['apple', 'ball'],
  });
  assert.equal(created, true);
  const again = await start(db, 'en-zoo', { totalExercises: 12 }, job.idempotencyKey);
  assert.equal(again.created, false);
  assert.equal(again.job.id, job.id);
  await assert.rejects(start(db, 'en-zoo', {}), /уже идёт/);

  const done = await drain(ctx, job.id);
  assert.equal(done.status, 'awaiting-review', done.error ?? '');
  assert.deepEqual(done.output!.distribution, [6, 6]);
  assert.equal(done.output!.words.length, 8);
  assert.ok(done.usage.images === 9 && done.usage.estimatedUsd > 0.3, JSON.stringify(done.usage));
  const tasks = await jobTasks(db, job.id);
  assert.equal(tasks.filter((x) => x.status !== 'succeeded').length, 0);
  assert.deepEqual(
    [...new Set(tasks.map((x) => x.stage))],
    ['plan', 'text', 'review', 'media-plan', 'cover', 'image', 'audio', 'assemble'],
  );
  const rows = await db.select().from(lessons).where(eq(lessons.courseId, 'en-zoo'));
  assert.deepEqual(rows.map((r) => r.id).sort(), ['en-zoo-01', 'en-zoo-02', 'en-zoo-03']);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r.document]));
  assert.ok(byId['en-zoo-01']!.exercises.length === 6 && byId['en-zoo-02']!.exercises.length === 6);
  // The set ends with sentences from its words: 4 for each age group, each recorded.
  const sentenceLesson = byId['en-zoo-03']!;
  assert.equal(sentenceLesson.exercises.length, 8);
  assert.ok(sentenceLesson.exercises.every((e) => e.type === 'build-sentence' && e.ageBands));
  assert.equal(sentenceLesson.media.filter((m) => m.id.startsWith('sentence-')).length, 8);
  assert.ok(rows.every((r) => r.document.media.every((m) => m.assetId)));
  const generated = await db.select().from(assets).where(eq(assets.generationTaskId, tasks[0]!.id));
  assert.equal(generated.length, 0); // plan task produced no media
  const all = await db.query.assets.findMany({
    where: (a, { eq: e }) => e(a.status, 'draft'),
  });
  // «Вставь слово» records its whole sentence.
  const gaps = rows.flatMap((r) => r.document.exercises).filter((e) => e.type === 'fill-gap');
  assert.ok(gaps.length > 0 && gaps.every((e) => e.type === 'fill-gap' && e.audioId));
  assert.equal(
    all.filter((a) => a.provenance.source === 'generated').length,
    25 + gaps.length, // cover + 8 pictures + 8 word and 8 sentence recordings + gap sentences
    JSON.stringify(all.map((a) => [a.kind, a.width, a.altText, a.provenance.source])),
  );
  const course = (await db.query.courses.findFirst({
    where: (c, { eq: e }) => e(c.id, 'en-zoo'),
  }))!;
  assert.ok(course.coverAssetId);
  assert.equal(course.topic, 'Зоопарк');

  // The draft is a valid release once the set is made public.
  await db.update(courses).set({ visibility: 'published' }).where(eq(courses.id, 'en-zoo'));
  const built = buildRelease(await loadBuildInput(db, 99));
  assert.deepEqual(built.errors, []);
  assert.ok(built.release!.catalog.courses.some((c) => c.id === 'en-zoo' && c.cover));

  // Regenerating after a manual edit keeps the admin's version and stores the AI variant aside.
  // Words already in the course are avoided by the plan; the required ones and the cover repeat
  // exactly, so their media is reused rather than generated again.
  await db
    .update(lessons)
    .set({ title: 'Правка админа', editRevision: sql`${lessons.editRevision} + 1` })
    .where(eq(lessons.id, 'en-zoo-01'));
  provider.calls.length = 0;
  const second = await start(db, 'en-zoo', { totalExercises: 12, targetWords: ['apple', 'ball'] });
  const secondDone = await drain(ctx, second.job.id);
  assert.equal(secondDone.status, 'awaiting-review', secondDone.error ?? '');
  assert.equal(secondDone.output!.conflicts!.length, 3);
  assert.ok(secondDone.warnings.some((w) => /изменён вручную/.test(w)));
  const diagnostics = JSON.stringify({
    calls: provider.calls,
    words: secondDone.output!.words.map((w) => w.key),
  });
  assert.ok(
    secondDone.output!.words.some((w) => w.key === 'apple'),
    diagnostics,
  );
  const reusedKeys = ['apple', 'ball', 'cover'];
  assert.equal(
    provider.calls.filter((c) => reusedKeys.includes(c.targetId)).length,
    0,
    diagnostics,
  );
  const fresh = secondDone.output!.words.filter((w) => !reusedKeys.includes(w.key));
  assert.ok(fresh.length >= 4, diagnostics);
  assert.equal(provider.calls.filter((c) => c.stage === 'image').length, fresh.length, diagnostics);
  const edited = (await db.query.lessons.findFirst({
    where: (l, { eq: e }) => e(l.id, 'en-zoo-01'),
  }))!;
  assert.equal(edited.title, 'Правка админа');
});

test('«Какая картинка?» and «Ответь Тиму»: scenes are drawn, phrases and lines recorded', async (t) => {
  const ctx0 = await createTestContext(t);
  if (!ctx0) return;
  const { db, contentRoot, storageRoot } = ctx0;
  await importPublishedContent(db, contentRoot);
  await makeCourse(db, 'en-phrases');
  const ctx = context(db, storageRoot, new FakeProvider());
  const { job } = await start(db, 'en-phrases', {
    totalExercises: 12,
    mix: ['scene-choice', 'dialogue', 'place-it', 'listen-and-select'],
  });
  const done = await drain(ctx, job.id);
  assert.equal(done.status, 'awaiting-review', done.error ?? '');
  const rows = await db.select().from(lessons).where(eq(lessons.courseId, 'en-phrases'));
  const exercises = rows.flatMap((r) => r.document.exercises);
  const scenes = exercises.filter((e) => e.type === 'scene-choice');
  const talks = exercises.filter((e) => e.type === 'dialogue');
  assert.ok(scenes.length > 0 && talks.length > 0, JSON.stringify(exercises.map((e) => e.type)));
  // Every scene has its own picture, every phrase and line its recording.
  for (const row of rows) {
    const ids = new Map(row.document.media.map((m) => [m.id, m]));
    for (const e of row.document.exercises) {
      if (e.type === 'scene-choice') {
        assert.equal(e.options.length, 3);
        assert.ok(e.options.every((o) => ids.get(o.imageId)?.kind === 'image'));
        assert.equal(ids.get(e.audioId)?.kind, 'audio');
      }
      if (e.type === 'dialogue') {
        assert.equal(e.replies.length, 3);
        assert.ok([e.audioId, ...e.replies.map((r) => r.audioId)].every((a) => ids.has(a)));
      }
      if (e.type === 'place-it') {
        // Zones from the objects found on the drawn scene, not the provisional row.
        assert.ok(e.zones.length >= 2, JSON.stringify(e));
        assert.notDeepEqual(e.zones, provisionalZones(e.zones.length));
        assert.equal(e.answerId, 'z1');
        assert.equal(ids.get(e.sceneImageId)?.kind, 'image');
        assert.equal(ids.get(e.itemImageId)?.kind, 'image');
      }
    }
    assert.ok(
      row.document.media.every((m) => m.assetId),
      row.id,
    );
  }
  const places = exercises.filter((e) => e.type === 'place-it');
  assert.ok(places.length > 0);
  // Every scene got its own zones (exercises are renumbered after the model's answer).
  assert.ok(
    places.every(
      (e) => e.type === 'place-it' && !isDeepStrictEqual(e.zones, provisionalZones(e.zones.length)),
    ),
    JSON.stringify(places),
  );
  assert.equal(
    done.output!.media!.images,
    done.output!.words.length + scenes.length * 3 + places.length,
    'a picture per word and per scene',
  );
  await db.update(courses).set({ visibility: 'published' }).where(eq(courses.id, 'en-phrases'));
  assert.deepEqual(buildRelease(await loadBuildInput(db, 99)).errors, []);
});

test('a «Продвинутый» set builds on beginner words and keeps their pictures', async (t) => {
  const ctx0 = await createTestContext(t);
  if (!ctx0) return;
  const { db, contentRoot, storageRoot } = ctx0;
  await importPublishedContent(db, contentRoot);
  await db
    .insert(courses)
    .values({ id: 'en-adv', languageCode: 'en', title: 'Adv', tier: 'advanced' });
  const provider = new FakeProvider();
  const ctx = context(db, storageRoot, provider);
  // «fox» is a beginner word (the forest set); «big» is new.
  const { job } = await start(db, 'en-adv', {
    totalExercises: 6,
    level: 'advanced',
    targetWords: ['fox', 'big', 'small'],
    mix: ['scene-choice', 'listen-and-select'],
  });
  const done = await drain(ctx, job.id);
  assert.equal(done.status, 'awaiting-review', done.error ?? '');
  const fox = done.output!.words.find((w) => w.spelling === 'fox');
  assert.ok(fox?.image?.assetId, JSON.stringify(done.output!.words));
  const images = provider.calls.filter((c) => c.stage === 'image').map((c) => c.targetId);
  assert.ok(!images.includes(fox.key), 'no new picture for a known word');
  // The plan told the model which words are known.
  const plan = provider.calls.find((c) => c.stage === 'plan');
  assert.ok(plan);
  const [lesson] = await db.select().from(lessons).where(eq(lessons.courseId, 'en-adv'));
  const media = lesson!.document.media.find((m) => m.id === `${fox.key}-image`);
  assert.equal(media?.assetId, fox.image.assetId);
});

test('transient failures back off and recover; permanent ones fail the job until retried', async (t) => {
  const ctx0 = await createTestContext(t);
  if (!ctx0) return;
  const { db, contentRoot, storageRoot } = ctx0;
  await importPublishedContent(db, contentRoot);
  await makeCourse(db, 'en-a');
  await makeCourse(db, 'en-b');
  const provider = new FakeProvider();
  const ctx = context(db, storageRoot, provider);

  // Two rate-limit failures per image: retry-wait with backoff, then success on the third try.
  const { job } = await start(db, 'en-a', {
    totalExercises: 6,
    simulate: { stage: 'image', times: 2, permanent: false, delayMs: 0 },
  });
  await runWorkerUntilIdle(ctx);
  const waiting = (await jobTasks(db, job.id)).filter((x) => x.status === 'retry-wait');
  assert.ok(waiting.length > 0);
  assert.ok(waiting.every((x) => x.nextAttemptAt! > new Date() && /rate limit/.test(x.lastError!)));
  const done = await drain(ctx, job.id);
  assert.equal(done.status, 'awaiting-review', done.error ?? '');
  const images = (await jobTasks(db, job.id)).filter((x) => x.stage === 'image');
  assert.ok(images.every((x) => x.attempts === 3 && x.status === 'succeeded'));

  // Five failures of one word exceed the budget of three attempts: the job fails, the rest is cancelled…
  // (`zebra` is new: the words of the first job already have reusable audio artifacts.)
  const b = await start(db, 'en-b', {
    totalExercises: 6,
    targetWords: ['zebra'],
    simulate: { stage: 'audio', targetId: 'zebra', times: 5, permanent: false, delayMs: 0 },
  });
  const failed = await drain(ctx, b.job.id);
  assert.equal(failed.status, 'failed');
  assert.match(failed.error!, /audio/);
  const tasksB = await jobTasks(db, b.job.id);
  assert.ok(tasksB.some((x) => x.stage === 'audio' && x.status === 'failed' && x.attempts === 3));
  assert.ok(tasksB.some((x) => x.stage === 'assemble' && x.status === 'cancelled'));
  assert.equal((await db.select().from(lessons).where(eq(lessons.courseId, 'en-b'))).length, 0);
  // …and a manual retry of the failed step extends the budget and finishes the job.
  for (const task of tasksB.filter((x) => x.status === 'failed'))
    await retryTask(db, b.job.id, task.id, null);
  const recovered = await drain(ctx, b.job.id);
  assert.equal(recovered.status, 'awaiting-review', recovered.error ?? '');
  // One word lesson and the sentence lesson.
  assert.equal((await db.select().from(lessons).where(eq(lessons.courseId, 'en-b'))).length, 2);
});

test('cancel, expired leases and the cost limit', async (t) => {
  const ctx0 = await createTestContext(t);
  if (!ctx0) return;
  const { db, contentRoot, storageRoot } = ctx0;
  await importPublishedContent(db, contentRoot);
  const provider = new FakeProvider();
  const ctx = context(db, storageRoot, provider);

  await makeCourse(db, 'en-c');
  const { job } = await start(db, 'en-c', { totalExercises: 6 });
  const first = await runWorkerOnce(ctx);
  assert.equal(first?.stage, 'plan');
  await cancelJob(db, job.id, null);
  const cancelled = await drain(ctx, job.id);
  assert.equal(cancelled.status, 'cancelled');
  const tasks = await jobTasks(db, job.id);
  assert.ok(tasks.filter((x) => x.status === 'cancelled').length > 0);
  assert.equal(tasks.filter((x) => x.status === 'pending').length, 0);
  await assert.rejects(cancelJob(db, job.id, null), /уже в состоянии/);

  // A worker that died mid-task: its lease expires and another worker picks the task up.
  await makeCourse(db, 'en-d');
  const d = await start(db, 'en-d', { totalExercises: 6 });
  const claimed = (await claimTask(db, 'dead-worker'))!;
  assert.equal(claimed.jobId, d.job.id);
  assert.equal(await claimTask(db, 'other-worker'), null);
  await db
    .update(generationTasks)
    .set({ leaseUntil: new Date(Date.now() - 1000) })
    .where(eq(generationTasks.id, claimed.id));
  assert.equal(await recoverLeases(db), 1);
  const dDone = await drain(ctx, d.job.id);
  assert.equal(dDone.status, 'awaiting-review', dDone.error ?? '');
  const planTask = (await jobTasks(db, d.job.id)).find((x) => x.stage === 'plan')!;
  assert.equal(planTask.attempts, 2);

  // The cost cap stops the job before the budget is gone.
  await makeCourse(db, 'en-e');
  const e = await start(db, 'en-e', { totalExercises: 6 }, crypto.randomUUID(), 0.05);
  const capped = await drain(ctx, e.job.id);
  assert.equal(capped.status, 'failed');
  assert.match(capped.error!, /лимит стоимости/);
  const pendingOrRunning = await db
    .select()
    .from(generationTasks)
    .where(
      and(
        eq(generationTasks.jobId, e.job.id),
        inArray(generationTasks.status, ['pending', 'running']),
      ),
    );
  assert.equal(pendingOrRunning.length, 0);
});
