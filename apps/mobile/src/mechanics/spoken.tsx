import { View } from 'react-native';
import type { CourseLesson } from '@lingvohero/contracts';
import { useSharedAudio } from '../components/AudioControl';
import { Icon } from '../components/ui';
import { mediaSource } from '../content/client';
import { colors } from '../theme';

/* For a child who cannot read yet (`preReader` in kit.ts) a written word is a speaker: a tap
   says the word. The word itself appears once the task is solved. */

export function useSpokenWords(lesson: CourseLesson) {
  const { play, playing } = useSharedAudio();
  const source = (wordId: string) =>
    mediaSource(lesson, lesson.words.find((w) => w.id === wordId)!.audioId);
  return {
    say: (wordId: string) => void play(source(wordId)),
    saying: (wordId: string) => playing === source(wordId),
  };
}

export function Speaker({ on, size = 36 }: { on: boolean; size?: number }) {
  return (
    <View testID="spoken-word">
      <Icon name={on ? 'volume-high' : 'volume-medium'} size={size} color={colors.blueInk} />
    </View>
  );
}
