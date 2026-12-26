import { z } from 'zod';
import { id } from './mechanics/shared';

/*
 * «Умное повторение»: what the child remembers of each word of a learning language. Words are
 * keyed by language and word id (`en/fox`): a word met in several lessons is one word. The
 * server keeps the authoritative copy (`learner_words`, updated from verified attempts) and
 * sends it with every account snapshot; the app extends it for lessons not synced yet.
 * Days are calendar days of the child (`YYYY-MM-DD`, learning-core `dayKey`/`wallClock`).
 */
export const WORD_BOX_MAX = 5;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const wordMemoryEntrySchema = z.object({
  /** The lesson the word was last met in (a review loads its package). */
  lessonId: id,
  version: z.number().int().positive(),
  /** Leitner box: 0 = just missed, 5 = known for a long time. */
  box: z.number().int().min(0).max(WORD_BOX_MAX),
  /** The day the word is due for review again. */
  due: day,
  /** The last day the word was played. */
  last: day,
  /** Runs that played the word, and runs with a mistake on it. */
  seen: z.number().int().nonnegative(),
  misses: z.number().int().nonnegative(),
  /** How often the word was played in each mechanic (`choice:<preset>` for choices). */
  kinds: z.record(z.string().max(60), z.number().int().nonnegative()).optional(),
});
export const wordMemorySchema = z.record(z.string().max(170), wordMemoryEntrySchema);
export type WordMemoryEntry = z.infer<typeof wordMemoryEntrySchema>;
export type WordMemory = z.infer<typeof wordMemorySchema>;
/** The key of a word in `WordMemory`. */
export const memoryKey = (language: string, wordId: string) => `${language}/${wordId}`;
