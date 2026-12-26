import type { ExerciseType } from '@lingvohero/contracts';
import { buildSentence } from './build-sentence';
import { buildWord } from './build-word';
import { catchWord } from './catch-word';
import { fillGap } from './fill-gap';
import { choice } from './choice';
import { listenAndSelect } from './listen-and-select';
import { matchPairs } from './match-pairs';
import { memory } from './memory';
import { sceneChoice } from './scene-choice';
import { dialogue } from './dialogue';
import { placeIt } from './place-it';
import type { MobileMechanic } from './types';

/* How the app shows each mechanic (the data side is in contracts/src/mechanics). The app asks
   the server for lessons of every contracts mechanic, so each needs a view here. */
const MECHANICS: { [K in ExerciseType]: MobileMechanic<K> } = {
  'listen-and-select': listenAndSelect,
  'match-pairs': matchPairs,
  'build-word': buildWord,
  choice,
  'build-sentence': buildSentence,
  memory,
  'catch-word': catchWord,
  'fill-gap': fillGap,
  'scene-choice': sceneChoice,
  dialogue,
  'place-it': placeIt,
};
// One cast: TypeScript cannot correlate an exercise's `type` with the module it selects.
export const mechanicFor = (type: ExerciseType) =>
  MECHANICS[type] as unknown as MobileMechanic<ExerciseType>;
export type { MechanicProps } from './types';
