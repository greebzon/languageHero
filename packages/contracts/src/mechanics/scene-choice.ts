import { z } from 'zod';
import { base, draftBase, draftRef, id, unique, type Fail, type LessonRefs } from './shared';

/* «Какая картинка?»: a short phrase in the language being learned is heard («a small green
   frog»), the child picks the one of 2–4 scenes it describes. The scenes differ in a single
   detail (size, colour, number, place, action), so one known word is not enough: the whole
   phrase must be understood. Each scene is a picture of its own (`imageId`), the phrase has its
   recording (`audioId`). `wordIds` names the lesson words the phrase practises. The answer is
   `{choiceId}`. */
type Scenes = {
  phrase: string;
  audioId: string;
  options: { id: string; imageId: string }[];
  answerId: string;
  wordIds?: string[];
};

const option = (ref: z.ZodString) => z.object({ id, imageId: ref });

export const sceneChoice = {
  exercise: z.object({
    ...base,
    type: z.literal('scene-choice'),
    phrase: z.string().min(1).max(120),
    audioId: id,
    options: z.array(option(id)).min(2).max(4),
    answerId: id,
    wordIds: z.array(id).max(6).optional(),
  }),
  draft: z.object({
    ...draftBase,
    type: z.literal('scene-choice'),
    phrase: z.string().max(120),
    audioId: draftRef,
    options: z.array(option(draftRef)).max(4),
    answerId: draftRef,
    wordIds: z.array(draftRef).max(6).optional(),
  }),
  answer: z.object({ choiceId: id }),
  validate(ex: Scenes, { words, media }: LessonRefs, fail: Fail) {
    const ids = ex.options.map((o) => o.id);
    if (!unique(ids) || !ids.includes(ex.answerId) || !unique(ex.options.map((o) => o.imageId)))
      return fail('Invalid scene options');
    if (ex.options.some((o) => media.get(o.imageId) !== 'image'))
      return fail('Missing scene picture');
    if (media.get(ex.audioId) !== 'audio') fail('Missing phrase audio');
    if ((ex.wordIds ?? []).some((w) => !words.has(w))) fail('Unknown word in phrase');
  },
  words: (ex: Pick<Scenes, 'wordIds'>) => [...new Set(ex.wordIds ?? [])],
  mapWords: <T extends Pick<Scenes, 'wordIds'>>(ex: T, f: (id: string) => string) =>
    ex.wordIds ? { ...ex, wordIds: ex.wordIds.map(f) } : ex,
};
