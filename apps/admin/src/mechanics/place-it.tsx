import { Field } from '../components/ui';
import { AudioButtons, Sprite } from './shared';
import { MediaSelect, WordChecks } from './media-select';
import type { AdminMechanic, EditorProps, PreviewProps } from './types';

type Box = { x: number; y: number; w: number; h: number };
const percent = (v: number) => Math.round(v * 100);

function Editor({ exercise, words, media, errors, onChange }: EditorProps<'place-it'>) {
  const setBox = (index: number, key: keyof Box, value: number) =>
    onChange({
      ...exercise,
      zones: exercise.zones.map((z, i) =>
        i === index ? { ...z, box: { ...z.box, [key]: Math.min(1, Math.max(0, value / 100)) } } : z,
      ),
    });
  return (
    <>
      <Field
        label="Инструкция"
        hint="на изучаемом языке: «Put the ball under the table»"
        error={errors('instruction')}
      >
        <input
          type="text"
          value={exercise.instruction}
          onChange={(e) => onChange({ ...exercise, instruction: e.target.value })}
        />
      </Field>
      <div className="grid-2">
        <MediaSelect
          label="Звук инструкции"
          kind="audio"
          value={exercise.audioId}
          media={media}
          error={errors('audioId')}
          onSelect={(audioId) => onChange({ ...exercise, audioId })}
        />
        <MediaSelect
          label="Сцена"
          kind="image"
          value={exercise.sceneImageId}
          media={media}
          error={errors('sceneImageId')}
          onSelect={(sceneImageId) => onChange({ ...exercise, sceneImageId })}
        />
        <MediaSelect
          label="Предмет"
          hint="обычно картинка слова урока"
          kind="image"
          value={exercise.itemImageId}
          media={media}
          error={errors('itemImageId')}
          onSelect={(itemImageId) => onChange({ ...exercise, itemImageId })}
        />
      </div>
      <Field
        label="Места"
        hint="2–4 прямоугольника в процентах от сцены (x, y — левый верхний угол); отметьте верное"
        error={errors('zones')}
        group
      >
        {exercise.zones.map((z, i) => (
          <span key={z.id} className="row">
            <input
              type="radio"
              name={`${exercise.id}-answer`}
              aria-label={`Верное место ${i + 1}`}
              checked={exercise.answerId === z.id}
              onChange={() => onChange({ ...exercise, answerId: z.id })}
            />
            {(['x', 'y', 'w', 'h'] as const).map((key) => (
              <label key={key} className="row small">
                {key}
                <input
                  type="number"
                  min={0}
                  max={100}
                  style={{ width: 64 }}
                  value={percent(z.box[key])}
                  onChange={(e) => setBox(i, key, Number(e.target.value) || 0)}
                />
              </label>
            ))}
            <button
              className="btn light sm"
              type="button"
              onClick={() =>
                onChange({ ...exercise, zones: exercise.zones.filter((x) => x.id !== z.id) })
              }
            >
              Убрать
            </button>
          </span>
        ))}
        {exercise.zones.length < 4 && (
          <button
            className="btn light sm"
            type="button"
            onClick={() =>
              onChange({
                ...exercise,
                zones: [
                  ...exercise.zones,
                  { id: `z${Date.now().toString(36)}`, box: { x: 0.1, y: 0.1, w: 0.25, h: 0.25 } },
                ],
              })
            }
          >
            + Место
          </button>
        )}
      </Field>
      <WordChecks
        value={exercise.wordIds ?? []}
        words={words}
        error={errors('wordIds')}
        onChange={(wordIds) => onChange({ ...exercise, wordIds })}
      />
    </>
  );
}

const SIDE = 320;

function Preview({
  lesson,
  exercise,
  draft,
  correct,
  mediaUrls,
  onChange,
}: PreviewProps<'place-it'>) {
  const chosen = draft && 'choiceId' in draft ? draft.choiceId : null;
  return (
    <>
      <p className="muted small">Послушай и выбери место, куда положить предмет.</p>
      <AudioButtons src={mediaUrls[exercise.audioId]!} />
      {correct && <h3 style={{ textAlign: 'center' }}>{exercise.instruction}</h3>}
      <div style={{ position: 'relative', width: SIDE, height: SIDE, margin: '12px auto' }}>
        <Sprite lesson={lesson} id={exercise.sceneImageId} size={SIDE} mediaUrls={mediaUrls} />
        {exercise.zones.map((z, i) => (
          <button
            key={z.id}
            type="button"
            aria-label={`Место ${i + 1}`}
            disabled={correct}
            onClick={() => onChange({ choiceId: z.id })}
            style={{
              position: 'absolute',
              left: z.box.x * SIDE,
              top: z.box.y * SIDE,
              width: z.box.w * SIDE,
              height: z.box.h * SIDE,
              border: `2px ${chosen === z.id ? 'solid' : 'dashed'} ${
                correct && z.id === exercise.answerId ? '#22C55E' : '#36B6FB'
              }`,
              borderRadius: 10,
              background: chosen === z.id ? '#EDF8FFAA' : 'transparent',
              padding: 0,
            }}
          >
            {chosen === z.id && (
              <Sprite lesson={lesson} id={exercise.itemImageId} size={40} mediaUrls={mediaUrls} />
            )}
          </button>
        ))}
      </div>
      <div style={{ textAlign: 'center' }}>
        <Sprite lesson={lesson} id={exercise.itemImageId} size={64} mediaUrls={mediaUrls} />
      </div>
    </>
  );
}

export const placeIt: AdminMechanic<'place-it'> = {
  label: 'Положи на место',
  create: (id) => ({
    id,
    prompt: '',
    hint: '',
    type: 'place-it',
    instruction: '',
    audioId: '',
    sceneImageId: '',
    itemImageId: '',
    zones: [
      { id: 'z1', box: { x: 0.1, y: 0.5, w: 0.3, h: 0.3 } },
      { id: 'z2', box: { x: 0.6, y: 0.5, w: 0.3, h: 0.3 } },
    ],
    answerId: 'z1',
    wordIds: [],
  }),
  Editor,
  Preview,
};
