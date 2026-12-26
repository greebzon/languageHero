import { keep } from './adapt';
import type { Rules } from './types';

/* «Положи на место»: the zone the instruction names. Younger children choose among two places. */
export const placeIt: Rules<'place-it'> = {
  assess(exercise, answer) {
    if (!('choiceId' in answer) || !exercise.zones.some((z) => z.id === answer.choiceId))
      return 'invalid';
    return answer.choiceId === exercise.answerId ? 'correct' : 'wrong';
  },
  solve: (exercise) => ({ choiceId: exercise.answerId }),
  adapt: (exercise, { limits, rand }) => ({
    ...exercise,
    zones: keep(
      exercise.zones,
      limits.options < 6 ? 2 : limits.options,
      (z) => z.id === exercise.answerId,
      rand,
    ),
  }),
};
