import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ChoiceOptions, ChoiceView, ExerciseOf } from '@lingvohero/contracts';
import { Heading, Icon, Label } from '../components/ui';
import { LessonImage } from '../components/LessonImage';
import { AudioControl } from '../components/AudioControl';
import type { TextKey } from '../i18n';
import { colors } from '../theme';
import { kit, useExerciseKit } from './kit';
import { Speaker, useSpokenWords } from './spoken';
import type { MechanicProps, MobileMechanic } from './types';

const instructions: Record<ChoiceOptions, TextKey> = {
  image: 'exercise.choosePicture',
  text: 'exercise.chooseWord',
  letter: 'exercise.chooseLetter',
  'yes-no': 'exercise.chooseYesNo',
};

/* What a child who cannot read yet gets for a piece to be read: a written word is heard, its
   translation is a picture. */
const UNREAD: Partial<Record<ChoiceView, ChoiceView>> = { text: 'audio', translation: 'image' };
function unreadShow(show: ExerciseOf<'choice'>['show']) {
  const pieces = show.map((p) => ({ ...p, view: UNREAD[p.view] ?? p.view }));
  return pieces.filter(
    (p, i) => pieces.findIndex((q) => q.view === p.view && q.wordId === p.wordId) === i,
  );
}

/** The word with the letter asked about standing out: a child who cannot read matches shapes. */
function LetterModel({
  spelling,
  letter,
  style,
}: {
  spelling: string;
  letter: string;
  style: object;
}) {
  const at = spelling.indexOf(letter);
  return (
    <Heading testID="letter-model" style={[s.questionText, s.ghost, style]}>
      {spelling.slice(0, at)}
      <Heading style={[s.questionText, s.letter]}>{letter}</Heading>
      {spelling.slice(at + letter.length)}
    </Heading>
  );
}

/* «Выбор»: the question is made of `show` pieces, the options look the way `as` says. */
function Choice({ lesson, exercise, draft, correct, onChange }: MechanicProps<'choice'>) {
  const { t, word, size, direction, translated, preReader } = useExerciseKit(lesson);
  const { say, saying } = useSpokenWords(lesson);
  const show = preReader ? unreadShow(exercise.show) : exercise.show;
  // The options are written words: a child who cannot read yet hears them.
  const spoken = preReader && exercise.as === 'text';
  const letter = exercise.options.find((o) => o.id === exercise.answerId)?.letter?.normalize('NFC');
  const spelling = show[0] && word(show[0].wordId).spelling.normalize('NFC');
  const model =
    preReader && letter && spelling?.includes(letter) ? { spelling, letter } : undefined;
  const instruction: TextKey = spoken
    ? 'exercise.chooseSpoken'
    : model
      ? 'exercise.chooseLetterModel'
      : preReader && exercise.as === 'image' && show.some((p) => p.view === 'audio')
        ? 'exercise.listen'
        : instructions[exercise.as];
  const chosen = draft && 'choiceId' in draft ? draft.choiceId : null;
  const option = (id: string, label: string, content: ReactNode, style?: object) => (
    <Pressable
      key={id}
      testID={`option-${id}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: chosen === id, disabled: correct }}
      disabled={correct}
      onPress={() => {
        onChange({ choiceId: id });
        const wordId = exercise.options.find((o) => o.id === id)?.wordId;
        if (spoken && wordId) say(wordId);
      }}
      style={[
        style ?? kit.card,
        chosen === id && kit.selected,
        correct && id === exercise.answerId && kit.correct,
      ]}
    >
      {content}
    </Pressable>
  );
  return (
    <>
      <Label style={kit.instructions}>{t(instruction)}</Label>
      {show.length > 0 && (
        <View style={s.question}>
          {show.map(({ view, wordId }, i) => {
            const w = word(wordId);
            if (view === 'audio')
              return (
                <View key={i} style={s.audio}>
                  <AudioControl lesson={lesson} audioId={w.audioId} caption="audio.word" autoPlay />
                </View>
              );
            if (view === 'image')
              return <LessonImage key={i} lesson={lesson} id={w.imageId} size={130} />;
            return (
              <Heading key={i} style={[s.questionText, view === 'text' && direction]}>
                {view === 'text' ? w.text : w.translation}
              </Heading>
            );
          })}
          {model && <LetterModel {...model} style={direction} />}
        </View>
      )}
      {exercise.as === 'yes-no' ? (
        <View style={s.yesNo}>
          {(['yes', 'no'] as const).map((id) =>
            option(
              id,
              t(id === 'yes' ? 'exercise.yes' : 'exercise.no'),
              <>
                <Icon
                  name={id === 'yes' ? 'checkmark-circle' : 'close-circle'}
                  color={id === 'yes' ? colors.green : colors.amberDark}
                  size={44}
                />
                <Heading style={kit.word}>
                  {t(id === 'yes' ? 'exercise.yes' : 'exercise.no')}
                </Heading>
              </>,
            ),
          )}
        </View>
      ) : exercise.as === 'letter' ? (
        <View style={[kit.tiles, direction]}>
          {exercise.options.map((o) =>
            option(
              o.id,
              t('exercise.letter', { letter: o.letter ?? '' }),
              <Heading>{o.letter}</Heading>,
              kit.tile,
            ),
          )}
        </View>
      ) : (
        <View style={kit.grid}>
          {exercise.options.map((o) => {
            const w = word(o.wordId!);
            // Under a picture the word appears only once solved: before, it would be the answer.
            const caption =
              correct && o.id === exercise.answerId
                ? exercise.as === 'image'
                  ? w.text
                  : translated
                    ? w.translation
                    : ' '
                : ' ';
            return option(
              o.id,
              exercise.as === 'image'
                ? t('exercise.optionPicture', { number: exercise.options.indexOf(o) + 1 })
                : w.text,
              <>
                {exercise.as === 'image' ? (
                  <LessonImage lesson={lesson} id={w.imageId} size={size} />
                ) : spoken && !correct ? (
                  <Speaker on={saying(w.id)} size={48} />
                ) : (
                  <Heading style={[s.optionWord, direction]}>{w.text}</Heading>
                )}
                <Label style={kit.translation}>{caption}</Label>
              </>,
            );
          })}
        </View>
      )}
    </>
  );
}
export const choice: MobileMechanic<'choice'> = { View: Choice };

const s = StyleSheet.create({
  question: { alignItems: 'center', gap: 10 },
  audio: { alignSelf: 'stretch' },
  questionText: { fontSize: 30, lineHeight: 38, textAlign: 'center' },
  ghost: { color: '#B9C6D6' },
  letter: { color: colors.blueInk },
  optionWord: { fontSize: 22, lineHeight: 30, paddingVertical: 14 },
  yesNo: { flexDirection: 'row', gap: 12, marginTop: 18 },
});
