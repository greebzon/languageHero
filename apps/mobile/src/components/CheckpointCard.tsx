import { StyleSheet, View } from 'react-native';
import type { CheckpointCard as Card } from '@lingvohero/learning-core';
import { Heading, Label, ToyButton } from './ui';
import { fonts } from '../theme';
import { useT } from '../i18n';

/**
 * «Закрепление» on the map, after the last set it covers: closed until those sets are done,
 * then a lesson where their words meet in new mechanics (a chest for the first pass).
 */
export function CheckpointCard({
  card,
  busy,
  onStart,
}: {
  card: Card;
  busy: boolean;
  onStart: () => void;
}) {
  const { t } = useT();
  return (
    <View
      testID={`checkpoint-${card.id}`}
      style={[s.card, card.kind === 'final' && s.final, !card.unlocked && s.locked]}
    >
      <View style={s.head}>
        <Label style={s.icon}>{card.passed ? '🏅' : card.unlocked ? '🔁' : '🔒'}</Label>
        <View style={s.flex}>
          <Heading style={s.title}>
            {card.kind === 'final' ? t('home.checkpoint.finalTitle') : t('home.checkpoint.title')}
          </Heading>
          <Label style={s.text}>
            {!card.unlocked
              ? t('home.checkpoint.locked', { done: card.done, total: card.courseIds.length })
              : card.passed
                ? t('home.checkpoint.passed')
                : t('home.checkpoint.ready')}
          </Label>
        </View>
      </View>
      {card.unlocked && (
        <ToyButton
          testID={`start-${card.id}`}
          title={
            busy
              ? t('common.preparingLesson')
              : card.passed
                ? t('home.checkpoint.again')
                : t('home.checkpoint.start')
          }
          icon={card.passed ? 'refresh' : 'sparkles'}
          tone={card.passed ? 'light' : 'amber'}
          disabled={busy}
          onPress={onStart}
          style={s.button}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    gap: 12,
    padding: 16,
    borderRadius: 24,
    backgroundColor: '#FFF7E8',
    borderWidth: 2,
    borderColor: '#F7DDAE',
    borderStyle: 'dashed',
  },
  final: { backgroundColor: '#FFF0D5', borderColor: '#F0B44C' },
  locked: { opacity: 0.7 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { fontSize: 30, lineHeight: 38 },
  flex: { flex: 1 },
  title: { fontSize: 18, lineHeight: 24, color: '#5C3A00' },
  text: { fontSize: 13, lineHeight: 19, color: '#6B5530', fontFamily: fonts.body },
  button: { borderRadius: 30 },
});
