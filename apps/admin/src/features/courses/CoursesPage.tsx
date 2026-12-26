import { Fragment } from 'react';
import { Link, useSearchParams } from 'react-router';
import { TIERS } from '@lingvohero/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, describeError } from '../../app/api';
import type { Course } from '../../app/types';
import { Badge, Notice } from '../../components/ui';
import { useLanguages } from '../languages/LanguagesPage';
import { previewUrl } from '../media/AssetPicker';
import { TIER_LABELS } from './tiers';

export function useCourses(language?: string) {
  return useQuery({
    queryKey: ['courses', language ?? 'all'],
    queryFn: () =>
      api<{ items: Course[]; total: number }>(
        `/courses?limit=100${language ? `&language=${language}` : ''}`,
      ),
  });
}

export function CoursesPage() {
  const [params, setParams] = useSearchParams();
  const language = params.get('language') ?? '';
  const languages = useLanguages();
  const courses = useCourses(language || undefined);
  const queryClient = useQueryClient();
  const reorder = useMutation({
    mutationFn: (ids: string[]) =>
      api(`/languages/${language}/course-order`, { method: 'PUT', body: { ids } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['courses'] }),
  });
  // Grouped by tier the way the app shows them; inside a tier, in the panel's order.
  const all = courses.data?.items ?? [];
  const items = TIERS.flatMap((tier) => all.filter((c) => c.tier === tier));
  const move = (index: number, delta: number) => {
    const ids = items.map((c) => c.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length || items[target]!.tier !== items[index]!.tier) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    reorder.mutate(ids);
  };
  return (
    <>
      <div className="page-head">
        <h1>Сеты</h1>
        <Link className="btn" to="/courses/new">
          + Новый сет
        </Link>
      </div>
      <div className="row" style={{ marginBottom: 14 }}>
        <label className="row">
          <span className="small">Язык</span>
          <select
            value={language}
            onChange={(e) => setParams(e.target.value ? { language: e.target.value } : {})}
          >
            <option value="">Все языки</option>
            {(languages.data ?? []).map((l) => (
              <option key={l.code} value={l.code}>
                {l.title} ({l.code})
              </option>
            ))}
          </select>
        </label>
        {language && (
          <span className="muted small">
            Сеты сгруппированы по уровням сложности. Внутри уровня порядок в списке — порядок
            открытия: следующий сет открывается после прохождения предыдущего (если у сета не задан
            свой порог звёзд). Сам уровень открывается по звёздам — пороги в разделе «Языки».
          </span>
        )}
      </div>
      {courses.error && <Notice tone="error">{describeError(courses.error)}</Notice>}
      {reorder.error && <Notice tone="error">{describeError(reorder.error)}</Notice>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {language && <th>Порядок</th>}
              <th>Сет</th>
              <th>Язык</th>
              <th>Статус</th>
              <th>Уроков</th>
              <th>Ревизия</th>
            </tr>
          </thead>
          <tbody>
            {items.map((course, index) => (
              <Fragment key={course.id}>
                {course.tier !== items[index - 1]?.tier && (
                  <tr>
                    <th colSpan={language ? 6 : 5} className="small">
                      {TIER_LABELS[course.tier]}
                    </th>
                  </tr>
                )}
                <tr>
                  {language && (
                    <td>
                      <span className="row">
                        <button
                          className="btn light sm"
                          type="button"
                          aria-label="Выше"
                          disabled={items[index - 1]?.tier !== course.tier || reorder.isPending}
                          onClick={() => move(index, -1)}
                        >
                          ↑
                        </button>
                        <button
                          className="btn light sm"
                          type="button"
                          aria-label="Ниже"
                          disabled={items[index + 1]?.tier !== course.tier || reorder.isPending}
                          onClick={() => move(index, 1)}
                        >
                          ↓
                        </button>
                      </span>
                    </td>
                  )}
                  <td>
                    <span className="row">
                      {course.cover && (
                        <img className="thumb" src={previewUrl(course.cover.url, 320)} alt="" />
                      )}
                      <span>
                        <Link to={`/courses/${course.id}`}>{course.title}</Link>
                        <div className="muted small">
                          <code>{course.id}</code>
                        </div>
                      </span>
                    </span>
                  </td>
                  <td>
                    <code>{course.languageCode}</code>
                  </td>
                  <td>
                    <Badge value={course.visibility} />
                  </td>
                  <td>{course.lessonCount}</td>
                  <td className="muted small">
                    {course.publishedRevision ? `#${course.publishedRevision}` : '—'}
                  </td>
                </tr>
              </Fragment>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  Сетов пока нет.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
