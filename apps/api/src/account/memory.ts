import { eq } from 'drizzle-orm';
import {
  memoryKey,
  type CourseLesson,
  type LearningState,
  type WordMemory,
} from '@lingvohero/contracts';
import { seedMemory } from '@lingvohero/learning-core';
import type { Db, Tx } from '../db/client.js';
import { learnerWords } from '../db/schema.js';

/*
 * «Умное повторение» storage: one row per word the child knows (`learner_words`). The rules
 * live in learning-core (`updateMemory`, `seedMemory`); this file only moves rows in and out.
 */

export async function loadMemory(tx: Db | Tx, userId: string): Promise<WordMemory> {
  const rows = await tx.select().from(learnerWords).where(eq(learnerWords.userId, userId));
  return Object.fromEntries(
    rows.map((r) => [
      memoryKey(r.language, r.wordId),
      {
        lessonId: r.lessonId,
        version: r.lessonVersion,
        box: r.box,
        due: r.dueDay,
        last: r.lastDay,
        seen: r.seen,
        misses: r.misses,
        kinds: r.kinds,
      },
    ]),
  );
}

/** Writes the words that changed between `before` and `after`. */
export async function saveMemory(
  tx: Db | Tx,
  userId: string,
  before: WordMemory,
  after: WordMemory,
) {
  for (const [key, entry] of Object.entries(after)) {
    if (before[key] && JSON.stringify(before[key]) === JSON.stringify(entry)) continue;
    const slash = key.indexOf('/');
    const language = key.slice(0, slash);
    const wordId = key.slice(slash + 1);
    const values = {
      lessonId: entry.lessonId,
      lessonVersion: entry.version,
      box: entry.box,
      dueDay: entry.due,
      lastDay: entry.last,
      seen: entry.seen,
      misses: entry.misses,
      kinds: entry.kinds ?? {},
    };
    await tx
      .insert(learnerWords)
      .values({ userId, language, wordId, ...values })
      .onConflictDoUpdate({
        target: [learnerWords.userId, learnerWords.language, learnerWords.wordId],
        set: values,
      });
  }
}

/**
 * The child's memory; an account that finished lessons before memory existed gets it seeded
 * once from its progress (lessons whose package is gone are skipped).
 */
export async function memoryFor(
  tx: Db | Tx,
  userId: string,
  learning: LearningState,
  day: string,
  lessonOf: (id: string, version: number) => Promise<CourseLesson>,
): Promise<WordMemory> {
  const memory = await loadMemory(tx, userId);
  const finished = Object.entries(learning.progress);
  if (Object.keys(memory).length || !finished.length) return memory;
  const lessons = [];
  for (const [id, progress] of finished) {
    try {
      lessons.push({
        lesson: await lessonOf(id, progress.completedVersion),
        bestStars: progress.bestStars,
      });
    } catch {
      // A version no longer in the store teaches nothing to seed from.
    }
  }
  const seeded = seedMemory(memory, lessons, day);
  await saveMemory(tx, userId, memory, seeded);
  return seeded;
}
