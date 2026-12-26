import { z } from 'zod';
import { base, draftBase, draftRef, id, unique, type Fail, type LessonRefs } from './shared';
import { sentenceKey } from './build-sentence';

/* «Ответь Тиму»: Тим asks a short question in the language being learned («How old are you?»),
   the child picks the reply that answers it among 2–4. Every reply is a natural sentence; the
   wrong ones just do not answer the question. The question and each reply have a recording, so a
   child who cannot read yet hears them. `wordIds` names the lesson words the exchange practises.
   The answer is `{choiceId}`. */
type Dialogue = {
  question: string;
  audioId: string;
  replies: { id: string; text: string; audioId: string }[];
  answerId: string;
  wordIds?: string[];
};

const reply = (ref: z.ZodString) => z.object({ id, text: z.string().min(1).max(80), audioId: ref });

export const dialogue = {
  exercise: z.object({
    ...base,
    type: z.literal('dialogue'),
    question: z.string().min(1).max(120),
    audioId: id,
    replies: z.array(reply(id)).min(2).max(4),
    answerId: id,
    wordIds: z.array(id).max(6).optional(),
  }),
  draft: z.object({
    ...draftBase,
    type: z.literal('dialogue'),
    question: z.string().max(120),
    audioId: draftRef,
    replies: z.array(z.object({ id, text: z.string().max(80), audioId: draftRef })).max(4),
    answerId: draftRef,
    wordIds: z.array(draftRef).max(6).optional(),
  }),
  answer: z.object({ choiceId: id }),
  validate(ex: Dialogue, { words, media }: LessonRefs, fail: Fail) {
    const ids = ex.replies.map((r) => r.id);
    if (
      !unique(ids) ||
      !ids.includes(ex.answerId) ||
      !unique(ex.replies.map((r) => sentenceKey(r.text)))
    )
      return fail('Invalid replies');
    if ([ex.audioId, ...ex.replies.map((r) => r.audioId)].some((a) => media.get(a) !== 'audio'))
      return fail('Missing dialogue audio');
    if ((ex.wordIds ?? []).some((w) => !words.has(w))) fail('Unknown word in dialogue');
  },
  words: (ex: Pick<Dialogue, 'wordIds'>) => [...new Set(ex.wordIds ?? [])],
  mapWords: <T extends Pick<Dialogue, 'wordIds'>>(ex: T, f: (id: string) => string) =>
    ex.wordIds ? { ...ex, wordIds: ex.wordIds.map(f) } : ex,
};
