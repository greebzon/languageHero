import { Pressable, StyleSheet, View } from 'react-native';
import { Heading, Icon, Label, Tim } from '../components/ui';
import { AudioControl, useSharedAudio } from '../components/AudioControl';
import { mediaSource } from '../content/client';
import { colors } from '../theme';
import { kit, useExerciseKit } from './kit';
import { Speaker } from './spoken';
import type { MechanicProps, MobileMechanic } from './types';

/* «Ответь Тиму»: Тим asks, the child answers. Every reply is said when tapped, so a child who
   cannot read yet chooses by ear (the written replies appear once the task is solved). */
function Dialogue({ lesson, exercise, draft, correct, onChange }: MechanicProps<'dialogue'>) {
  const { t, direction, preReader } = useExerciseKit(lesson);
  const { play, playing } = useSharedAudio();
  const chosen = draft && 'choiceId' in draft ? draft.choiceId : null;
  const hidden = preReader && !correct;
  return (
    <>
      <Label style={kit.instructions}>{t('exercise.dialogue')}</Label>
      <View
        style={s.ask}
        accessible
        accessibilityLabel={t('exercise.timAsks', { question: exercise.question })}
      >
        <Tim size={56} />
        <View style={s.bubble}>
          <Heading style={[s.question, direction]}>{hidden ? '…?' : exercise.question}</Heading>
        </View>
      </View>
      <AudioControl
        lesson={lesson}
        audioId={exercise.audioId}
        caption="audio.timQuestion"
        autoPlay
      />
      <View style={s.replies}>
        {exercise.replies.map((r) => {
          const source = mediaSource(lesson, r.audioId);
          return (
            <Pressable
              key={r.id}
              testID={`reply-${r.id}`}
              accessibilityRole="button"
              accessibilityLabel={t('exercise.reply', { text: r.text })}
              accessibilityState={{ selected: chosen === r.id, disabled: correct }}
              disabled={correct}
              onPress={() => {
                onChange({ choiceId: r.id });
                void play(source);
              }}
              style={[
                s.reply,
                chosen === r.id && kit.selected,
                correct && r.id === exercise.answerId && kit.correct,
              ]}
            >
              {hidden ? (
                <Speaker on={playing === source} />
              ) : (
                <>
                  <Icon
                    name={playing === source ? 'volume-high' : 'chatbubble-ellipses-outline'}
                    size={22}
                    color={colors.blueInk}
                  />
                  <Heading style={[s.replyText, direction]}>{r.text}</Heading>
                </>
              )}
            </Pressable>
          );
        })}
      </View>
    </>
  );
}
export const dialogue: MobileMechanic<'dialogue'> = { View: Dialogue };

const s = StyleSheet.create({
  ask: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  bubble: {
    flex: 1,
    padding: 14,
    borderRadius: 20,
    borderTopStartRadius: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: colors.line,
  },
  question: { fontSize: 22, lineHeight: 30 },
  replies: { gap: 10, marginTop: 16 },
  reply: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 60,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: colors.line,
    backgroundColor: '#FFFFFF',
  },
  replyText: { flex: 1, fontSize: 20, lineHeight: 28 },
});
