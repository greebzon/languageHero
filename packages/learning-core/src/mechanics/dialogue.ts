import { keep } from './adapt';
import type { Rules } from './types';

/* «Ответь Тиму»: the reply that answers Тим's question. Younger children choose among fewer. */
export const dialogue: Rules<'dialogue'> = {
  assess(exercise, answer) {
    if (!('choiceId' in answer) || !exercise.replies.some((r) => r.id === answer.choiceId))
      return 'invalid';
    return answer.choiceId === exercise.answerId ? 'correct' : 'wrong';
  },
  solve: (exercise) => ({ choiceId: exercise.answerId }),
  adapt: (exercise, { limits, rand }) => ({
    ...exercise,
    // Replies are sentences to listen to or read: two are enough for the younger group.
    replies: keep(
      exercise.replies,
      limits.options < 6 ? 2 : limits.options,
      (r) => r.id === exercise.answerId,
      rand,
    ),
  }),
};
