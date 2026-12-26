import { memo, useMemo, useState } from 'react';
import { localizeLesson, memoryKey, type WordMemoryEntry } from '@lingvohero/contracts';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import type { CourseLesson } from '@lingvohero/contracts';
import { isWeak } from '@lingvohero/learning-core';
import { Screen } from '../../src/components/Screen';
import { Heading, Icon, Label, ToyButton } from '../../src/components/ui';
import { LessonImage } from '../../src/components/LessonImage';
import { AudioControl } from '../../src/components/AudioControl';
import { useDemo } from '../../src/state/DemoProvider';
import { colors, fonts } from '../../src/theme';
import { useT } from '../../src/i18n';
import { languageName, showTranslation, wordDirection } from '../../src/i18n/content';

type Entry = {
  word: CourseLesson['words'][number];
  lesson: CourseLesson;
  /** What the child remembers of the word (none before the word was played). */
  memory?: WordMemoryEntry;
};
type Strength = 'fresh' | 'growing' | 'familiar' | 'learned';
const strengthOf = (box: number): Strength =>
  box === 0 ? 'fresh' : box <= 2 ? 'growing' : box <= 4 ? 'familiar' : 'learned';
/* Five leaves, as many green as the word's box: how firmly it is remembered. */
function Leaves({ box }: { box: number }) {
  const { t } = useT();
  return (
    <View
      style={s.leaves}
      accessible
      accessibilityLabel={t(`words.strength.${strengthOf(box)}`)}
      testID={`strength-${box}`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon
          key={n}
          name={n <= box ? 'leaf' : 'leaf-outline'}
          size={13}
          color={n <= box ? '#22C55E' : '#C9D3DF'}
        />
      ))}
    </View>
  );
}
/* Cards are memoized so a playing-state change in one button does not redraw the whole grid. */
const WordCard = memo(function WordCard({
  word,
  lesson,
  memory,
  translated,
  direction,
}: Entry & { translated: boolean; direction: 'ltr' | 'rtl' }) {
  return (
    <View style={s.card}>
      <View style={s.picture}>
        <LessonImage lesson={lesson} id={word.imageId} size={100} />
      </View>
      <Heading style={[s.word, { direction }]}>{word.text}</Heading>
      {translated && <Label style={s.translation}>{word.translation}</Label>}
      {memory && <Leaves box={memory.box} />}
      <AudioControl compact lesson={lesson} audioId={word.audioId} />
    </View>
  );
});
export default function WordsScreen() {
  const { library, catalog, fullCatalog, language, memory, startReview, loadingLesson } = useDemo();
  const { t, locale } = useT();
  const [onlyWeak, setOnlyWeak] = useState(false);
  const words = useMemo(() => {
    const refs = catalog.courses.filter((c) => c.language === language).flatMap((c) => c.lessons);
    const lessons = library.filter((l) =>
      refs.some((r) => r.id === l.id && r.version === l.version),
    );
    return [
      ...new Map(
        lessons.flatMap((lesson) => {
          // Meanings in the interface language; the audio and pictures stay the package's.
          const local = localizeLesson(lesson, locale);
          return local.words.map(
            (word) =>
              [word.id, { word, lesson, memory: memory[memoryKey(language, word.id)] }] as const,
          );
        }),
      ).values(),
    ];
  }, [library, catalog, language, locale, memory]);
  const weak = words.filter((e) => e.memory && isWeak(e.memory));
  const shown = onlyWeak ? weak : words;
  async function reviewWeak() {
    if (await startReview({ weakOnly: true })) router.push('/lesson');
  }
  const translated = showTranslation(language, locale);
  const direction = wordDirection(fullCatalog, language);
  return (
    <Screen scroll={false}>
      <FlatList
        data={shown}
        keyExtractor={(e) => e.word.id}
        numColumns={2}
        renderItem={({ item }) => (
          <WordCard
            word={item.word}
            lesson={item.lesson}
            memory={item.memory}
            translated={translated}
            direction={direction}
          />
        )}
        columnWrapperStyle={s.row}
        contentContainerStyle={s.page}
        style={s.list}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={5}
        removeClippedSubviews
        ListHeaderComponent={
          <View>
            <Label style={s.eyebrow}>{t('words.eyebrow')}</Label>
            <Heading style={s.title}>{t('words.title')}</Heading>
            <Label style={s.subtitle}>{t('words.subtitle')}</Label>
            <View style={s.topic}>
              <Icon name="leaf-outline" size={18} />
              <Label style={s.topicText}>{languageName(fullCatalog, language, locale)}</Label>
              <Label style={s.count}>{t('words.count', { n: words.length })}</Label>
            </View>
            <View style={s.filters} accessibilityRole="tablist">
              {([false, true] as const).map((weakOnly) => (
                <Pressable
                  key={String(weakOnly)}
                  testID={weakOnly ? 'words-weak' : 'words-all'}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: onlyWeak === weakOnly }}
                  aria-selected={onlyWeak === weakOnly}
                  onPress={() => setOnlyWeak(weakOnly)}
                  style={[s.filter, onlyWeak === weakOnly && s.filterOn]}
                >
                  <Label style={[s.filterText, onlyWeak === weakOnly && s.filterTextOn]}>
                    {weakOnly ? `${t('words.weak')} · ${weak.length}` : t('words.all')}
                  </Label>
                </Pressable>
              ))}
            </View>
            {onlyWeak && weak.length > 0 && (
              <ToyButton
                testID="review-weak-words"
                title={loadingLesson ? t('common.preparingLesson') : t('words.reviewWeak')}
                icon="fitness-outline"
                disabled={loadingLesson}
                onPress={() => void reviewWeak()}
                style={s.weakButton}
              />
            )}
          </View>
        }
        ListEmptyComponent={
          <Label>{onlyWeak && words.length ? t('words.weakEmpty') : t('words.empty')}</Label>
        }
        ListFooterComponent={
          <View style={s.tip}>
            <Icon name="bulb-outline" color={colors.amberDark} size={24} />
            <Label style={s.tipText}>{t('words.tip')}</Label>
          </View>
        }
      />
    </Screen>
  );
}
const s = StyleSheet.create({
  list: { flex: 1 },
  page: { padding: 22, paddingBottom: 28, width: '100%', maxWidth: 600, alignSelf: 'center' },
  row: { gap: 12, marginBottom: 12 },
  eyebrow: { fontSize: 10, color: colors.muted, letterSpacing: 1.5, fontFamily: fonts.bold },
  title: { fontSize: 27, marginTop: 8 },
  subtitle: { color: colors.muted, fontSize: 14, marginTop: 8 },
  topic: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 28, marginBottom: 16 },
  topicText: { flex: 1, fontFamily: fonts.heading, fontSize: 15 },
  count: { color: colors.muted, fontSize: 12 },
  card: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 23,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: colors.line,
    padding: 10,
    gap: 5,
  },
  picture: {
    alignItems: 'center',
    borderRadius: 16,
    backgroundColor: colors.cream,
    overflow: 'hidden',
  },
  word: { fontSize: 19, textAlign: 'center', marginTop: 3 },
  translation: { textAlign: 'center', color: colors.muted, fontSize: 12, marginBottom: 6 },
  tip: {
    flexDirection: 'row',
    backgroundColor: colors.cream,
    padding: 18,
    borderRadius: 20,
    gap: 11,
    alignItems: 'center',
    marginTop: 12,
  },
  tipText: { flex: 1, fontSize: 12, color: colors.muted, lineHeight: 20 },
  leaves: { flexDirection: 'row', justifyContent: 'center', gap: 2, marginBottom: 4 },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  filter: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.line,
  },
  filterOn: { backgroundColor: '#F3EDFF', borderColor: '#6A3FB5' },
  filterText: { fontFamily: fonts.bold, fontSize: 13, color: colors.muted },
  filterTextOn: { color: '#6A3FB5' },
  weakButton: { marginBottom: 14, borderRadius: 30 },
});
