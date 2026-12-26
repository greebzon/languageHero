import type { DraftMedia } from '@lingvohero/contracts';
import { Field } from '../components/ui';

/** A select of the lesson's pictures or recordings (by media id). */
export function MediaSelect({
  label,
  kind,
  value,
  media,
  error,
  hint,
  onSelect,
}: {
  label: string;
  kind: 'image' | 'audio';
  value: string;
  media: DraftMedia[];
  error?: string[];
  hint?: string;
  onSelect: (id: string) => void;
}) {
  return (
    <Field label={label} hint={hint} error={error}>
      <select value={value} onChange={(e) => onSelect(e.target.value)}>
        <option value="">— выберите —</option>
        {media
          .filter((m) => m.kind === kind)
          .map((m) => (
            <option key={m.id} value={m.id}>
              {m.id}
            </option>
          ))}
      </select>
    </Field>
  );
}

/** Checkboxes of the lesson words an exercise practises (`wordIds`). */
export function WordChecks({
  value,
  words,
  error,
  onChange,
}: {
  value: string[];
  words: { id: string; text: string; translation: string }[];
  error?: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <Field label="Слова урока в задании" hint="для повторения и памяти слов" error={error}>
      <span className="checks">
        {words.map((w) => (
          <label key={w.id}>
            <input
              type="checkbox"
              checked={value.includes(w.id)}
              onChange={(e) =>
                onChange(e.target.checked ? [...value, w.id] : value.filter((x) => x !== w.id))
              }
            />
            {w.text || w.id}
          </label>
        ))}
      </span>
    </Field>
  );
}
