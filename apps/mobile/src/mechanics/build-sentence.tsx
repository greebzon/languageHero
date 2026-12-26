import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { sentenceKey } from '@lingvohero/contracts';
import { sentenceTiles } from '@lingvohero/learning-core';
import { Heading, Label, ToyButton } from '../components/ui';
import { LessonImage } from '../components/LessonImage';
import { AudioControl } from '../components/AudioControl';
import { colors } from '../theme';
import { kit, useExerciseKit } from './kit';
import type { MechanicProps, MobileMechanic } from './types';

/** «i see a fox» → «I see a fox»: tiles are lowercase so the first one is not given away. */
const capitalised = (text: string, first: boolean) =>
  first ? text.charAt(0).toLocaleUpperCase() + text.slice(1) : text;

function BuildSentence(props: MechanicProps<'build-sentence'>) {
  const { preReader } = useExerciseKit(props.lesson);
  return preReader ? <ModelSentence {...props} /> : <PlainSentence {...props} />;
}

/* «По образцу», as in «Собери слово»: the sentence stands in faded words (pictures too, where
   a word has one), only its own tiles are offered and a tile lands only on the same word. The
   answer is the same `tileIds`, so grading and the server's replay need nothing new. */
function ModelSentence({
  lesson,
  exercise,
  draft,
  correct,
  onChange,
}: MechanicProps<'build-sentence'>) {
  const { t, word, direction } = useExerciseKit(lesson);
  const model = sentenceTiles(exercise);
  const sameWord = (id: string, index: number) =>
    sentenceKey(exercise.tokens.find((x) => x.id === id)?.text ?? '') ===
    sentenceKey(model[index]?.text ?? '');
  // A sentence begun without the model (the age was changed) starts again when it strays from it.
  const begun = draft && 'tileIds' in draft ? draft.tileIds : [];
  const chosen = begun.every(sameWord) ? begun : [];
  // The tile that did not fit flashes instead of landing in the sentence.
  const [miss, setMiss] = useState<string | null>(null);
  useEffect(() => {
    if (!miss) return;
    const timer = setTimeout(() => setMiss(null), 1500);
    return () => clearTimeout(timer);
  }, [miss]);
  const next = model[chosen.length];
  const picture = (wordId?: string) =>
    wordId && <LessonImage lesson={lesson} id={word(wordId).imageId} size={40} />;
  return (
    <>
      <Label style={kit.instructions}>{t('exercise.sentenceModel')}</Label>
      <AudioControl lesson={lesson} audioId={exercise.audioId} caption="audio.sentence" autoPlay />
      <View style={[s.answer, direction]} accessibilityLabel={t('exercise.sentenceBuilt')}>
        {model.map((tile, index) => {
          const placed = index < chosen.length;
          return (
            <View
              key={tile.id}
              testID={`word-slot-${index}`}
              accessible
              accessibilityLabel={t('exercise.wordTile', { word: tile.text })}
              style={[s.tile, placed ? kit.correct : [s.slot, tile === next && kit.selected]]}
            >
              <View style={!placed && s.faded}>{picture(tile.wordId)}</View>
              <Heading style={[s.text, !placed && s.ghost]}>
                {capitalised(tile.text, index === 0)}
                {correct && index === model.length - 1 ? '.' : ''}
              </Heading>
            </View>
          );
        })}
      </View>
      <Label accessibilityLiveRegion="polite" style={s.miss}>
        {miss ? t('exercise.otherWord') : ' '}
      </Label>
      <View style={[kit.tiles, direction]}>
        {exercise.tokens
          .filter((tile) => model.includes(tile))
          .map((tile) => {
            const used = chosen.includes(tile.id);
            return (
              <Pressable
                key={tile.id}
                testID={`token-${tile.id}`}
                accessibilityRole="button"
                accessibilityLabel={t('exercise.wordTile', { word: tile.text })}
                accessibilityState={{ disabled: correct || used }}
                disabled={correct || used}
                onPress={() => {
                  if (!sameWord(tile.id, chosen.length)) return setMiss(tile.id);
                  setMiss(null);
                  onChange({ tileIds: [...chosen, tile.id] });
                }}
                style={[s.tile, used && { opacity: 0.25 }, miss === tile.id && s.missed]}
              >
                {picture(tile.wordId)}
                <Heading style={s.text}>{tile.text}</Heading>
              </Pressable>
            );
          })}
      </View>
      {!correct && (
        <ToyButton
          title={t('exercise.restartSentence')}
          tone="light"
          onPress={() => onChange(null)}
        />
      )}
    </>
  );
}

function PlainSentence({
  lesson,
  exercise,
  draft,
  correct,
  onChange,
}: MechanicProps<'build-sentence'>) {
  const { t, word, direction } = useExerciseKit(lesson);
  const chosen = draft && 'tileIds' in draft ? draft.tileIds : [];
  const token = (id: string) => exercise.tokens.find((x) => x.id === id)!;
  return (
    <>
      <Label style={kit.instructions}>{t('exercise.sentence')}</Label>
      <AudioControl lesson={lesson} audioId={exercise.audioId} caption="audio.sentence" autoPlay />
      <View style={[s.answer, direction]} accessibilityLabel={t('exercise.sentenceBuilt')}>
        {chosen.length === 0 && (
          <Label style={{ color: colors.muted }}>{t('exercise.sentencePlaceholder')}</Label>
        )}
        {chosen.map((id, index) => (
          <Pressable
            key={id}
            testID={`placed-${id}`}
            accessibilityRole="button"
            accessibilityLabel={t('exercise.removeWord', {
              word: token(id).text,
              position: index + 1,
            })}
            disabled={correct}
            onPress={() => onChange({ tileIds: chosen.filter((x) => x !== id) })}
            style={[s.tile, kit.selected]}
          >
            <Heading style={s.text}>
              {capitalised(token(id).text, index === 0)}
              {correct && index === chosen.length - 1 ? '.' : ''}
            </Heading>
          </Pressable>
        ))}
      </View>
      <View style={[kit.tiles, direction]}>
        {exercise.tokens.map((tile) => {
          const used = chosen.includes(tile.id);
          return (
            <Pressable
              key={tile.id}
              testID={`token-${tile.id}`}
              accessibilityRole="button"
              accessibilityLabel={t('exercise.wordTile', { word: tile.text })}
              accessibilityState={{ disabled: correct || used }}
              disabled={correct || used}
              onPress={() => onChange({ tileIds: [...chosen, tile.id] })}
              style={[s.tile, used && { opacity: 0.25 }]}
            >
              {/* A word the child learned with a picture keeps it on its tile. */}
              {tile.wordId && (
                <LessonImage lesson={lesson} id={word(tile.wordId).imageId} size={40} />
              )}
              <Heading style={s.text}>{tile.text}</Heading>
            </Pressable>
          );
        })}
      </View>
      {!correct && (
        <ToyButton
          title={t('exercise.restartSentence')}
          tone="light"
          onPress={() => onChange(null)}
        />
      )}
    </>
  );
}
export const buildSentence: MobileMechanic<'build-sentence'> = { View: BuildSentence };

const s = StyleSheet.create({
  answer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    minHeight: 75,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 18,
    padding: 10,
    borderRadius: 18,
    backgroundColor: colors.mint,
  },
  tile: { ...StyleSheet.flatten(kit.tile), paddingVertical: 6, gap: 2 },
  text: { fontSize: 20, lineHeight: 26 },
  slot: { borderBottomWidth: 2, borderStyle: 'dashed', borderColor: '#B9C6D6' },
  ghost: { color: '#B9C6D6' },
  faded: { opacity: 0.45 },
  miss: { textAlign: 'center', fontSize: 13, color: colors.coral, marginTop: 8 },
  missed: { borderColor: colors.coral, backgroundColor: colors.cream },
});
