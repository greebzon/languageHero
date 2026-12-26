import { TIERS, type Tier } from '@lingvohero/contracts';

/* Difficulty tiers as the panel names them; the app shows the same names to children. */
export const TIER_LABELS: Record<Tier, string> = {
  beginner: 'Новичок',
  advanced: 'Продвинутый',
  master: 'Мастер',
  pro: 'Профи',
};

export const TIER_HINTS: Record<Tier, string> = {
  beginner: 'отдельные слова с картинками',
  advanced: 'фразы из знакомых слов',
  master: 'истории и диалоги на слух',
  pro: 'чтение и письмо',
};

export const tierOptions = TIERS.map((value) => ({
  value,
  label: TIER_LABELS[value],
  hint: TIER_HINTS[value],
}));
