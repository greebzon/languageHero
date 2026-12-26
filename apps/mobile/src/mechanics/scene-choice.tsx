import { Pressable, StyleSheet, View } from 'react-native';
import { Heading, Label } from '../components/ui';
import { LessonImage } from '../components/LessonImage';
import { AudioControl } from '../components/AudioControl';
import { kit, useExerciseKit } from './kit';
import type { MechanicProps, MobileMechanic } from './types';

/* «Какая картинка?»: the phrase is heard, not read (it shows once solved), and the scenes differ
   in one detail, so the child listens to the whole phrase, not to one known word. */
function SceneChoice({
  lesson,
  exercise,
  draft,
  correct,
  onChange,
}: MechanicProps<'scene-choice'>) {
  const { t, size, direction } = useExerciseKit(lesson);
  const chosen = draft && 'choiceId' in draft ? draft.choiceId : null;
  return (
    <>
      <Label style={kit.instructions}>{t('exercise.scene')}</Label>
      <AudioControl lesson={lesson} audioId={exercise.audioId} caption="audio.sentence" autoPlay />
      {correct && (
        <Heading testID="scene-phrase" style={[s.phrase, direction]}>
          {exercise.phrase}
        </Heading>
      )}
      <View style={kit.grid}>
        {exercise.options.map((o, i) => (
          <Pressable
            key={o.id}
            testID={`scene-option-${o.id}`}
            accessibilityRole="button"
            accessibilityLabel={t('exercise.sceneA11y', { n: i + 1 })}
            accessibilityState={{ selected: chosen === o.id, disabled: correct }}
            disabled={correct}
            onPress={() => onChange({ choiceId: o.id })}
            style={[
              kit.card,
              chosen === o.id && kit.selected,
              correct && o.id === exercise.answerId && kit.correct,
            ]}
          >
            <LessonImage lesson={lesson} id={o.imageId} size={size * 1.2} />
          </Pressable>
        ))}
      </View>
    </>
  );
}
export const sceneChoice: MobileMechanic<'scene-choice'> = { View: SceneChoice };

const s = StyleSheet.create({
  phrase: { fontSize: 24, lineHeight: 32, textAlign: 'center', marginTop: 12 },
});
