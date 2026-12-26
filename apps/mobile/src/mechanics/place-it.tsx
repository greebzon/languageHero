import { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { Label } from '../components/ui';
import { LessonImage } from '../components/LessonImage';
import { AudioControl } from '../components/AudioControl';
import { colors } from '../theme';
import { kit, useExerciseKit } from './kit';
import type { MechanicProps, MobileMechanic } from './types';

/* «Положи на место»: the instruction is heard, the item is dragged onto the place in the scene.
   Dropping it over a zone chooses that zone; tapping a zone does the same (small children who do
   not drag yet, screen readers). The chosen place shows the item in it. */
function PlaceIt({ lesson, exercise, draft, correct, onChange }: MechanicProps<'place-it'>) {
  const { t } = useExerciseKit(lesson);
  const chosen = draft && 'choiceId' in draft ? draft.choiceId : null;
  const [side, setSide] = useState(0);
  const scene = useRef<View>(null);
  const frame = useRef({ x: 0, y: 0 });
  const drag = useRef(new Animated.ValueXY()).current;
  const [dragging, setDragging] = useState(false);
  const zoneAt = (pageX: number, pageY: number) => {
    const x = (pageX - frame.current.x) / side;
    const y = (pageY - frame.current.y) / side;
    return exercise.zones.find(
      (z) => x >= z.box.x && x <= z.box.x + z.box.w && y >= z.box.y && y <= z.box.y + z.box.h,
    );
  };
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !correct,
        onMoveShouldSetPanResponder: () => !correct,
        onPanResponderGrant: () => {
          setDragging(true);
          // Where the scene is on the page now (the screen may have scrolled).
          scene.current?.measureInWindow((x, y) => (frame.current = { x, y }));
        },
        onPanResponderMove: Animated.event([null, { dx: drag.x, dy: drag.y }], {
          useNativeDriver: false,
        }),
        onPanResponderRelease: (_, g) => {
          setDragging(false);
          const zone = zoneAt(g.moveX, g.moveY);
          if (zone) onChange({ choiceId: zone.id });
          Animated.spring(drag, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
        },
        onPanResponderTerminate: () => {
          setDragging(false);
          drag.setValue({ x: 0, y: 0 });
        },
      }),
    // The zones and the scene's size decide where a drop lands.
    [correct, side, exercise.zones],
  );
  const item = Math.max(56, side * 0.18);
  return (
    <>
      <Label style={kit.instructions}>{t('exercise.place')}</Label>
      <AudioControl lesson={lesson} audioId={exercise.audioId} caption="audio.sentence" autoPlay />
      {correct && <Label style={s.instruction}>{exercise.instruction}</Label>}
      <View
        ref={scene}
        style={s.scene}
        onLayout={(e) => setSide(e.nativeEvent.layout.width)}
        testID="place-scene"
      >
        {side > 0 && <LessonImage lesson={lesson} id={exercise.sceneImageId} size={side} />}
        {side > 0 &&
          exercise.zones.map((z, i) => (
            <Pressable
              key={z.id}
              testID={`zone-${z.id}`}
              accessibilityRole="button"
              accessibilityLabel={t('exercise.placeA11y', { n: i + 1 })}
              accessibilityState={{ selected: chosen === z.id, disabled: correct }}
              disabled={correct}
              onPress={() => onChange({ choiceId: z.id })}
              style={[
                s.zone,
                {
                  left: z.box.x * side,
                  top: z.box.y * side,
                  width: z.box.w * side,
                  height: z.box.h * side,
                },
                dragging && s.zoneActive,
                chosen === z.id && s.zoneChosen,
                correct && z.id === exercise.answerId && s.zoneCorrect,
              ]}
            >
              {chosen === z.id && (
                <LessonImage
                  lesson={lesson}
                  id={exercise.itemImageId}
                  size={Math.min(item, z.box.w * side, z.box.h * side)}
                />
              )}
            </Pressable>
          ))}
      </View>
      {!correct && (
        <View style={s.tray}>
          <Animated.View
            {...responder.panHandlers}
            testID="place-item"
            accessible={false}
            style={[
              s.item,
              { width: item, height: item, transform: drag.getTranslateTransform() },
              dragging && s.itemDragging,
              // Already in a place: the tray keeps a faint copy to drag again.
              chosen && !dragging && s.itemPlaced,
            ]}
          >
            <LessonImage lesson={lesson} id={exercise.itemImageId} size={item - 8} />
          </Animated.View>
        </View>
      )}
    </>
  );
}
export const placeIt: MobileMechanic<'place-it'> = { View: PlaceIt };

const s = StyleSheet.create({
  instruction: { textAlign: 'center', fontSize: 18, marginBottom: 8, color: colors.ink },
  scene: {
    width: '100%',
    aspectRatio: 1,
    marginTop: 12,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: colors.line,
  },
  zone: {
    position: 'absolute',
    borderRadius: 14,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#36B6FB99',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoneActive: { backgroundColor: '#36B6FB22', borderColor: colors.sky },
  zoneChosen: { borderStyle: 'solid', borderColor: colors.sky, backgroundColor: '#EDF8FFAA' },
  zoneCorrect: { borderColor: colors.green, backgroundColor: '#E8F8E9AA' },
  tray: { alignItems: 'center', marginTop: 16, zIndex: 2 },
  item: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderBottomWidth: 5,
    borderColor: colors.line,
  },
  itemDragging: { borderColor: colors.sky, zIndex: 10 },
  itemPlaced: { opacity: 0.35 },
});
