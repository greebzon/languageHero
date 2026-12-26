import { z } from 'zod';
import { base, draftBase, draftRef, id, unique, type Fail, type LessonRefs } from './shared';

/* «Положи на место»: an instruction is heard («Put the ball under the table»), the child drags
   the item (`itemImageId`, usually a lesson word's picture) onto the place in the scene
   (`sceneImageId`) it names. The places are `zones`, boxes in fractions of the scene's width and
   height (x, y: top-left corner); one is right. A zone can also be tapped, for children who
   cannot drag yet and for screen readers. The answer is `{choiceId}` with the zone's id. */
type Place = {
  instruction: string;
  audioId: string;
  sceneImageId: string;
  itemImageId: string;
  zones: { id: string; box: { x: number; y: number; w: number; h: number } }[];
  answerId: string;
  wordIds?: string[];
};

export const zoneBoxSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0.04).max(1),
  h: z.number().min(0.04).max(1),
});
export type ZoneBox = z.infer<typeof zoneBoxSchema>;
const zone = z.object({ id, box: zoneBoxSchema });

export const placeIt = {
  exercise: z.object({
    ...base,
    type: z.literal('place-it'),
    instruction: z.string().min(1).max(120),
    audioId: id,
    sceneImageId: id,
    itemImageId: id,
    zones: z.array(zone).min(2).max(4),
    answerId: id,
    wordIds: z.array(id).max(6).optional(),
  }),
  draft: z.object({
    ...draftBase,
    type: z.literal('place-it'),
    instruction: z.string().max(120),
    audioId: draftRef,
    sceneImageId: draftRef,
    itemImageId: draftRef,
    zones: z.array(zone).max(4),
    answerId: draftRef,
    wordIds: z.array(draftRef).max(6).optional(),
  }),
  answer: z.object({ choiceId: id }),
  validate(ex: Place, { words, media }: LessonRefs, fail: Fail) {
    const ids = ex.zones.map((z) => z.id);
    if (!unique(ids) || !ids.includes(ex.answerId)) return fail('Invalid zones');
    if (ex.zones.some(({ box }) => box.x + box.w > 1.001 || box.y + box.h > 1.001))
      return fail('A zone leaves the scene');
    if (media.get(ex.sceneImageId) !== 'image' || media.get(ex.itemImageId) !== 'image')
      return fail('Missing scene or item picture');
    if (media.get(ex.audioId) !== 'audio') fail('Missing instruction audio');
    if ((ex.wordIds ?? []).some((w) => !words.has(w))) fail('Unknown word in instruction');
  },
  words: (ex: Pick<Place, 'wordIds'>) => [...new Set(ex.wordIds ?? [])],
  mapWords: <T extends Pick<Place, 'wordIds'>>(ex: T, f: (id: string) => string) =>
    ex.wordIds ? { ...ex, wordIds: ex.wordIds.map(f) } : ex,
};
