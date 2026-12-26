import { keep } from './adapt';
import type { Rules } from './types';

/* «Какая картинка?»: the scene the phrase describes. Younger children see fewer scenes. */
export const sceneChoice: Rules<'scene-choice'> = {
  assess(exercise, answer) {
    if (!('choiceId' in answer) || !exercise.options.some((o) => o.id === answer.choiceId))
      return 'invalid';
    return answer.choiceId === exercise.answerId ? 'correct' : 'wrong';
  },
  solve: (exercise) => ({ choiceId: exercise.answerId }),
  adapt: (exercise, { limits, rand }) => ({
    ...exercise,
    options: keep(
      exercise.options,
      Math.min(3, limits.options),
      (o) => o.id === exercise.answerId,
      rand,
    ),
  }),
};
