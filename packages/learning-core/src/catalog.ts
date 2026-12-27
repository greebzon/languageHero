import { TIERS, type Catalog, type LearningState, type Tier } from '@lingvohero/contracts';

/** Stars that open each tier when the language does not set its own (`tierStars`). */
export const DEFAULT_TIER_STARS: Record<Tier, number> = {
  beginner: 0,
  advanced: 60,
  master: 150,
  pro: 300,
};

/** The tier of a set or a preview: one without a tier is a beginner one. */
export const tierOf = (item: { tier?: Tier }): Tier => item.tier ?? 'beginner';

/** Stars that open `tier` in `language` (the first tier is always open). */
export function tierThreshold(catalog: Catalog, language: string, tier: Tier) {
  if (tier === 'beginner') return 0;
  const own = catalog.languages.find((l) => l.code === language)?.tierStars?.[tier];
  return own ?? DEFAULT_TIER_STARS[tier];
}

/**
 * The sets of a language as the map shows them, tier by tier (in catalog order inside a tier).
 * `stars` is the child's star total (every completion, repeats included: `Journal.stars`).
 * A set opens only once its tier is open (the tier's star threshold); then a set with
 * `unlockStars` opens once the total reaches it, and one without a threshold when the previous
 * set of the same tier is complete (the first set of a tier opens with the tier).
 * A started, complete or once-opened set stays open either way, and keeps its tier open too.
 */
export function courseCards(
  catalog: Catalog,
  state: LearningState,
  language: string,
  stars: number,
) {
  const courses = catalog.courses.filter((c) => c.language === language);
  const ordered = TIERS.flatMap((tier) => courses.filter((c) => tierOf(c) === tier));
  const progressOf = (course: (typeof courses)[number]) => {
    const completed = course.lessons.filter((l) => state.progress[l.id]).length;
    const complete =
      completed === course.lessons.length || !!state.completedCourseIds?.includes(course.id);
    const started = completed > 0 || course.lessons.some((l) => l.id === state.session?.lesson.id);
    const kept = started || complete || !!state.unlockedCourseIds?.includes(course.id);
    return { completed, complete, kept };
  };
  // A tier is open by stars, or because the child already has a set of it (access is never
  // taken away, also when the panel raises a threshold later).
  const open = new Set(
    TIERS.filter(
      (tier) =>
        stars >= tierThreshold(catalog, language, tier) ||
        ordered.some((c) => tierOf(c) === tier && progressOf(c).kept),
    ),
  );
  let previousComplete = true;
  let currentTier: Tier | null = null;
  return ordered.map((course) => {
    const tier = tierOf(course);
    if (tier !== currentTier) {
      currentTier = tier;
      previousComplete = true;
    }
    const { completed, complete, kept } = progressOf(course);
    const earned =
      open.has(tier) &&
      (course.unlockStars === undefined ? previousComplete : stars >= course.unlockStars);
    const unlocked = earned || kept;
    previousComplete = previousComplete && complete;
    const needed = Math.max(course.unlockStars ?? 0, tierThreshold(catalog, language, tier));
    return {
      course,
      tier,
      completed,
      complete,
      unlocked,
      stars: course.lessons.reduce((sum, l) => sum + (state.progress[l.id]?.bestStars ?? 0), 0),
      /** Stars still missing to open the set (0 when open or without a threshold). */
      starsNeeded: unlocked ? 0 : Math.max(0, needed - stars),
      next: course.lessons.find((l) => !state.progress[l.id]) ?? course.lessons[0],
    };
  });
}

export type CourseCard = ReturnType<typeof courseCards>[number];

/**
 * The four tiers of a language for the home screen: whether each is open, how many stars it
 * still needs, its sets and its «Скоро» previews. `soon` = the language has no sets of it yet.
 */
export function tierCards(catalog: Catalog, state: LearningState, language: string, stars: number) {
  const cards = courseCards(catalog, state, language, stars);
  const previews = (catalog.previews ?? []).filter((p) => p.language === language);
  return TIERS.map((tier) => {
    const own = cards.filter((c) => c.tier === tier);
    const threshold = tierThreshold(catalog, language, tier);
    const unlocked = stars >= threshold || own.some((c) => c.unlocked);
    return {
      tier,
      threshold,
      unlocked,
      starsNeeded: unlocked ? 0 : threshold - stars,
      soon: own.length === 0,
      cards: own,
      previews: previews.filter((p) => tierOf(p) === tier),
      completed: own.filter((c) => c.complete).length,
      total: own.length,
    };
  });
}

export type TierCard = ReturnType<typeof tierCards>[number];

// Once earned, access and set completion survive catalog reordering and new lessons.
export function reconcileCourseAccess(
  catalog: Catalog,
  state: LearningState,
  stars: number,
): LearningState {
  const unlocked = new Set(state.unlockedCourseIds ?? []);
  const completed = new Set(state.completedCourseIds ?? []);
  for (const language of catalog.languages) {
    for (const card of courseCards(catalog, state, language.code, stars)) {
      if (card.unlocked) unlocked.add(card.course.id);
      if (card.complete) completed.add(card.course.id);
    }
  }
  if (
    unlocked.size === (state.unlockedCourseIds?.length ?? 0) &&
    completed.size === (state.completedCourseIds?.length ?? 0)
  )
    return state;
  return { ...state, unlockedCourseIds: [...unlocked], completedCourseIds: [...completed] };
}

/**
 * The unfinished lesson the child can resume, or null. A session keeps a full snapshot of the
 * version it started on; once the catalog publishes a newer version (fixed pictures or sound),
 * resuming would keep showing the old material, so the stale session is not offered and the
 * next start begins the new version. A challenge, review or «Закрепление» is a snapshot of the
 * lessons it was assembled from, so a newer version of any of them counts the same way. Lessons
 * the catalog does not list are left alone.
 */
export function resumableSession(state: LearningState, catalog: Catalog) {
  const session = state.session;
  if (!session || session.finished) return null;
  const current = new Map(
    catalog.courses.flatMap((c) => c.lessons).map((l) => [l.id, l.version] as const),
  );
  const sources = [
    { lessonId: session.lesson.id, version: session.lesson.version },
    ...(session.boss?.lessons ?? []),
    ...(session.review?.words ?? []),
    ...(session.checkpoint?.words ?? []),
    ...(session.checkpoint?.sentences ?? []),
  ];
  return sources.some((s) => (current.get(s.lessonId) ?? 0) > s.version) ? null : session;
}
