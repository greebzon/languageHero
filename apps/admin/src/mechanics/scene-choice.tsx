import { Field } from '../components/ui';
import { AudioButtons, Sprite } from './shared';
import { MediaSelect, WordChecks } from './media-select';
import type { AdminMechanic, EditorProps, PreviewProps } from './types';

function Editor({ exercise, words, media, errors, onChange }: EditorProps<'scene-choice'>) {
  const setOption = (index: number, imageId: string) =>
    onChange({
      ...exercise,
      options: exercise.options.map((o, i) => (i === index ? { ...o, imageId } : o)),
    });
  return (
    <>
      <Field label="Фраза" hint="на изучаемом языке, её слышит ребёнок" error={errors('phrase')}>
        <input
          type="text"
          value={exercise.phrase}
          onChange={(e) => onChange({ ...exercise, phrase: e.target.value })}
        />
      </Field>
      <MediaSelect
        label="Звук фразы"
        kind="audio"
        value={exercise.audioId}
        media={media}
        error={errors('audioId')}
        onSelect={(audioId) => onChange({ ...exercise, audioId })}
      />
      <Field
        label="Сцены"
        hint="2–4 картинки, отличаются одной деталью; отметьте ту, что описывает фраза"
        error={errors('options')}
        group
      >
        {exercise.options.map((o, i) => (
          <span key={o.id} className="row">
            <input
              type="radio"
              name={`${exercise.id}-answer`}
              aria-label={`Верная сцена ${i + 1}`}
              checked={exercise.answerId === o.id}
              onChange={() => onChange({ ...exercise, answerId: o.id })}
            />
            <select
              aria-label={`Сцена ${i + 1}`}
              value={o.imageId}
              onChange={(e) => setOption(i, e.target.value)}
            >
              <option value="">— картинка —</option>
              {media
                .filter((m) => m.kind === 'image')
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
            </select>
            <button
              className="btn light sm"
              type="button"
              onClick={() =>
                onChange({ ...exercise, options: exercise.options.filter((x) => x.id !== o.id) })
              }
            >
              Убрать
            </button>
          </span>
        ))}
        {exercise.options.length < 4 && (
          <button
            className="btn light sm"
            type="button"
            onClick={() =>
              onChange({
                ...exercise,
                options: [...exercise.options, { id: `s${Date.now().toString(36)}`, imageId: '' }],
              })
            }
          >
            + Сцена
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

function Preview({
  lesson,
  exercise,
  draft,
  correct,
  mediaUrls,
  onChange,
}: PreviewProps<'scene-choice'>) {
  const chosen = draft && 'choiceId' in draft ? draft.choiceId : null;
  return (
    <>
      <p className="muted small">Послушай фразу и найди картинку, где всё именно так.</p>
      <AudioButtons src={mediaUrls[exercise.audioId]!} />
      {correct && <h2 style={{ textAlign: 'center' }}>{exercise.phrase}</h2>}
      <div className="tiles" style={{ justifyContent: 'center', margin: '16px 0' }}>
        {exercise.options.map((o) => (
          <button
            key={o.id}
            type="button"
            className={`letter ${chosen === o.id ? 'selected' : ''} ${correct && o.id === exercise.answerId ? 'correct' : ''}`}
            disabled={correct}
            onClick={() => onChange({ choiceId: o.id })}
          >
            <Sprite lesson={lesson} id={o.imageId} size={120} mediaUrls={mediaUrls} />
          </button>
        ))}
      </div>
    </>
  );
}

export const sceneChoice: AdminMechanic<'scene-choice'> = {
  label: 'Какая картинка?',
  create: (id) => ({
    id,
    prompt: '',
    hint: '',
    type: 'scene-choice',
    phrase: '',
    audioId: '',
    options: [
      { id: 's1', imageId: '' },
      { id: 's2', imageId: '' },
      { id: 's3', imageId: '' },
    ],
    answerId: 's1',
    wordIds: [],
  }),
  Editor,
  Preview,
};
