import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  createAudioPlayer,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  type AudioPlayer,
} from 'expo-audio';
import type { CourseLesson } from '@lingvohero/contracts';
import { mediaSource, seed } from '../content/client';
import { useDemo } from '../state/DemoProvider';
import { useT, type TextKey } from '../i18n';
import { Icon, Label } from './ui';
import { colors, fonts } from '../theme';

/* Word lists show dozens of compact buttons at once; a player per button would load every
   clip on mount and make scrolling stutter, so they share one lazily created player. It
   remembers the file, not the media id: lessons reuse an id for different recordings. */
type Source = string | number;
let shared: AudioPlayer | null = null;
let sharedSource: Source | null = null;
const listeners = new Set<() => void>();
function setShared(source: Source | null) {
  sharedSource = source;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
/** Recordings played one at a time on the shared player; `playing` is the one heard now. */
export function useSharedAudio() {
  if (!shared) shared = createAudioPlayer(null);
  const player = shared;
  const status = useAudioPlayerStatus(player);
  const current = useSyncExternalStore(subscribe, () => sharedSource);
  const { state, dispatch } = useDemo();
  async function play(source: Source) {
    if (!state.soundEnabled) dispatch({ type: 'sound', enabled: true });
    try {
      await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false });
      if (sharedSource !== source) {
        setShared(source);
        player.replace(source);
      } else await player.seekTo(0);
      player.play();
    } catch {
      setShared(null);
    }
  }
  return { play, playing: status.playing ? current : null };
}
function CompactSpeaker({
  source,
  word,
}: {
  source: Source;
  /* The spoken word, for screen readers. */
  word: string;
}) {
  const { t } = useT();
  const audio = useSharedAudio();
  const playing = audio.playing === source;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('audio.listenTo', { word })}
      onPress={() => void audio.play(source)}
      style={s.compact}
    >
      <Icon name={playing ? 'volume-high' : 'volume-medium-outline'} color={colors.blueInk} />
      <Label style={s.compactText}>{t('audio.listen')}</Label>
    </Pressable>
  );
}
export function AudioControl({
  audioId,
  compact = false,
  lesson = seed.lessons[0],
  caption = 'audio.question',
  autoPlay = false,
}: {
  audioId: string;
  compact?: boolean;
  lesson?: CourseLesson;
  /** The line above «Нажми и послушай» (default: «Какое слово прозвучало?»). */
  caption?: TextKey;
  /** Play once as soon as the sound is ready (when sound is on): tasks a child hears first. */
  autoPlay?: boolean;
}) {
  const source = mediaSource(lesson, audioId);
  if (compact)
    return (
      <CompactSpeaker
        source={source}
        word={lesson.words.find((w) => w.audioId === audioId)?.text ?? ''}
      />
    );
  return <FullControl audioId={audioId} source={source} caption={caption} autoPlay={autoPlay} />;
}
function FullControl({
  audioId,
  source,
  caption,
  autoPlay,
}: {
  audioId: string;
  source: string | number;
  caption: TextKey;
  autoPlay: boolean;
}) {
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);
  const { state, dispatch } = useDemo();
  const { t } = useT();
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (status.isLoaded) {
      setError(false);
      return;
    }
    const timer = setTimeout(() => setError(true), 10000);
    return () => clearTimeout(timer);
  }, [status.isLoaded, audioId]);
  // A child who cannot read yet hears the word as the task appears (once, never when muted).
  const autoPlayed = useRef(false);
  useEffect(() => {
    if (!autoPlay || autoPlayed.current || !status.isLoaded || !state.soundEnabled) return;
    autoPlayed.current = true;
    void play();
  }, [autoPlay, status.isLoaded, state.soundEnabled]);
  async function play() {
    if (!state.soundEnabled) dispatch({ type: 'sound', enabled: true });
    try {
      if (error) {
        player.replace(source);
        setError(false);
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false });
      player.setPlaybackRate(slow ? 0.7 : 1);
      await player.seekTo(0);
      player.play();
    } catch {
      setError(true);
    }
  }
  return (
    <View>
      <View style={s.row}>
        <Pressable
          accessibilityRole="button"
          testID="play-audio"
          accessibilityLabel={t('audio.playWord')}
          onPress={() => void play()}
          style={({ pressed }) => [s.play, pressed && { opacity: 0.8 }]}
        >
          <View style={s.speaker}>
            <Icon
              name={error ? 'refresh' : status.playing ? 'volume-high' : 'volume-medium'}
              size={28}
              color={colors.blueInk}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Label style={s.caption}>{status.playing ? t('audio.listening') : t(caption)}</Label>
            <Label style={s.title}>
              {error
                ? t('audio.reload')
                : !state.soundEnabled
                  ? t('audio.enable')
                  : status.playing
                    ? t('audio.playing')
                    : t('audio.tap')}
            </Label>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('audio.slow')}
          accessibilityState={{ selected: slow }}
          onPress={() => {
            setSlow(!slow);
            player.setPlaybackRate(!slow ? 0.7 : 1);
          }}
          style={[s.slow, slow && { backgroundColor: '#D5EDF9' }]}
        >
          <Icon name="speedometer-outline" size={23} color={colors.blueInk} />
          <Label style={s.speed}>{slow ? '0.7×' : '1×'}</Label>
        </Pressable>
      </View>
      {error && (
        <Label accessibilityLiveRegion="polite" style={s.error}>
          {t('audio.error')}
        </Label>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  play: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.blueLight,
    borderRadius: 22,
    padding: 14,
    borderBottomWidth: 4,
    borderBottomColor: '#CBDFEE',
    minHeight: 85,
  },
  speaker: {
    width: 46,
    height: 46,
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    fontSize: 8,
    lineHeight: 14,
    letterSpacing: 0.7,
    fontFamily: fonts.bold,
    color: colors.blueInk,
  },
  title: { fontSize: 14, lineHeight: 21, fontFamily: fonts.heading, color: colors.blueInk },
  slow: {
    minWidth: 58,
    minHeight: 72,
    backgroundColor: '#EDF3FA',
    borderRadius: 20,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  speed: { fontSize: 13, fontFamily: fonts.heading, color: colors.blueInk },
  error: { marginTop: 8, fontSize: 12, color: colors.coral },
  compact: {
    minHeight: 56,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 8,
    borderRadius: 14,
    backgroundColor: colors.blueLight,
  },
  compactText: { fontSize: 12, color: colors.blueInk, fontFamily: fonts.bold },
});
