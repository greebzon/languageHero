import { Field } from '../components/ui';
import { AudioButtons } from './shared';
import { MediaSelect, WordChecks } from './media-select';
import type { AdminMechanic, EditorProps, PreviewProps } from './types';

function Editor({ exercise, words, media, errors, onChange }: EditorProps<'dialogue'>) {
  const setReply = (index: number, patch: Partial<(typeof exercise.replies)[number]>) =>
    onChange({
      ...exercise,
      replies: exercise.replies.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    });
  const audios = media.filter((m) => m.kind === 'audio');
  return (
    <>
      <Field label="Вопрос Тима" hint="на изучаемом языке" error={errors('question')}>
        <input
          type="text"
          value={exercise.question}
          onChange={(e) => onChange({ ...exercise, question: e.target.value })}
        />
      </Field>
      <MediaSelect
        label="Звук вопроса"
        kind="audio"
        value={exercise.audioId}
        media={media}
        error={errors('audioId')}
        onSelect={(audioId) => onChange({ ...exercise, audioId })}
      />
      <Field
        label="Ответы"
        hint="2–4 фразы; неверные звучат естественно, но не отвечают на вопрос. Отметьте верный"
        error={errors('replies')}
        group
      >
        {exercise.replies.map((r, i) => (
          <span key={r.id} className="row">
            <input
              type="radio"
              name={`${exercise.id}-answer`}
              aria-label={`Верный ответ ${i + 1}`}
              checked={exercise.answerId === r.id}
              onChange={() => onChange({ ...exercise, answerId: r.id })}
            />
            <input
              type="text"
              aria-label={`Ответ ${i + 1}`}
              value={r.text}
              onChange={(e) => setReply(i, { text: e.target.value })}
            />
            <select
              aria-label={`Звук ответа ${i + 1}`}
              value={r.audioId}
              onChange={(e) => setReply(i, { audioId: e.target.value })}
            >
              <option value="">— звук —</option>
              {audios.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
            </select>
            <button
              className="btn light sm"
              type="button"
              onClick={() =>
                onChange({ ...exercise, replies: exercise.replies.filter((x) => x.id !== r.id) })
              }
            >
              Убрать
            </button>
          </span>
        ))}
        {exercise.replies.length < 4 && (
          <button
            className="btn light sm"
            type="button"
            onClick={() =>
              onChange({
                ...exercise,
                replies: [
                  ...exercise.replies,
                  { id: `r${Date.now().toString(36)}`, text: '', audioId: '' },
                ],
              })
            }
          >
            + Ответ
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

function Preview({ exercise, draft, correct, mediaUrls, onChange }: PreviewProps<'dialogue'>) {
  const chosen = draft && 'choiceId' in draft ? draft.choiceId : null;
  return (
    <>
      <p className="muted small">Послушай Тима и выбери, что ему ответить.</p>
      <h2>🦊 {exercise.question}</h2>
      <AudioButtons src={mediaUrls[exercise.audioId]!} />
      <div className="stack" style={{ margin: '16px 0' }}>
        {exercise.replies.map((r) => (
          <button
            key={r.id}
            type="button"
            className={`letter ${chosen === r.id ? 'selected' : ''} ${correct && r.id === exercise.answerId ? 'correct' : ''}`}
            disabled={correct}
            onClick={() => {
              onChange({ choiceId: r.id });
              void new Audio(mediaUrls[r.audioId]).play().catch(() => {});
            }}
          >
            {r.text}
          </button>
        ))}
      </div>
    </>
  );
}

export const dialogue: AdminMechanic<'dialogue'> = {
  label: 'Ответь Тиму',
  create: (id) => ({
    id,
    prompt: '',
    hint: '',
    type: 'dialogue',
    question: '',
    audioId: '',
    replies: [
      { id: 'r1', text: '', audioId: '' },
      { id: 'r2', text: '', audioId: '' },
      { id: 'r3', text: '', audioId: '' },
    ],
    answerId: 'r1',
    wordIds: [],
  }),
  Editor,
  Preview,
};
