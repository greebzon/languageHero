import type { ComponentProps } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type Ionicons from '@expo/vector-icons/Ionicons';
import type { Tier } from '@lingvohero/contracts';
import type { TierCard } from '@lingvohero/learning-core';
import { Heading, Icon, Label, Progress } from './ui';
import { fonts } from '../theme';
import { useT } from '../i18n';

/* How each tier looks on the home screen. */
export const TIER_LOOK: Record<
  Tier,
  { icon: ComponentProps<typeof Ionicons>['name']; color: string; tint: string; dark: string }
> = {
  beginner: { icon: 'leaf', color: '#22C55E', tint: '#E1FFEB', dark: '#006E2F' },
  advanced: { icon: 'rocket', color: '#36B6FB', tint: '#E3F4FF', dark: '#00598A' },
  master: { icon: 'trophy', color: '#8B5CF6', tint: '#F3EDFF', dark: '#5B2FA8' },
  pro: { icon: 'diamond', color: '#F59E0B', tint: '#FFF0D5', dark: '#855300' },
};

/**
 * The four difficulty tiers in a row above the sets: progress of an open tier, the stars a
 * closed one still needs, «Скоро» for a tier without sets. The chosen one filters the list.
 */
export function TierStrip({
  tiers,
  selected,
  stars,
  onSelect,
}: {
  tiers: TierCard[];
  selected: Tier;
  stars: number;
  onSelect: (tier: Tier) => void;
}) {
  const { t, tn } = useT();
  return (
    <View style={s.wrap}>
      <Heading style={s.title}>{t('home.tiers.title')}</Heading>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.row}
        accessibilityRole="tablist"
      >
        {tiers.map((tier) => {
          const look = TIER_LOOK[tier.tier];
          const active = tier.tier === selected;
          const name = t(`home.tiers.names.${tier.tier}`);
          const status = tier.soon
            ? t('home.soon')
            : !tier.unlocked
              ? t('home.tiers.starsShort', {
                  stars: Math.min(stars, tier.threshold),
                  total: tier.threshold,
                })
              : tn('home.tiers.sets', tier.total, { done: tier.completed });
          return (
            <Pressable
              key={tier.tier}
              testID={`tier-${tier.tier}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              aria-selected={active}
              accessibilityLabel={`${t('home.tiers.a11y', { name })}. ${status}`}
              onPress={() => onSelect(tier.tier)}
              style={[
                s.card,
                { backgroundColor: active ? look.tint : '#FFFFFF' },
                active && { borderColor: look.color },
              ]}
            >
              <View style={s.top}>
                <View
                  style={[
                    s.icon,
                    { backgroundColor: tier.unlocked && !tier.soon ? look.color : '#CBD5E1' },
                  ]}
                >
                  <Icon name={look.icon} size={18} color="#FFFFFF" />
                </View>
                {(!tier.unlocked || tier.soon) && (
                  <Icon
                    name={tier.soon ? 'hourglass-outline' : 'lock-closed'}
                    size={15}
                    color="#68788E"
                  />
                )}
              </View>
              <Label style={[s.name, active && { color: look.dark }]} numberOfLines={1}>
                {name}
              </Label>
              <Label style={s.status} numberOfLines={1}>
                {status}
              </Label>
              {!tier.soon && (
                <Progress
                  value={
                    tier.unlocked
                      ? tier.completed / Math.max(1, tier.total)
                      : Math.min(1, stars / Math.max(1, tier.threshold))
                  }
                  color={tier.unlocked ? look.color : '#94A3B8'}
                />
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 10 },
  title: { fontSize: 20, lineHeight: 26, color: '#0D1C2E' },
  row: { gap: 10, paddingVertical: 4, paddingEnd: 4 },
  card: {
    width: 138,
    padding: 12,
    gap: 6,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: 'transparent',
    boxShadow: '0 4px 14px rgba(13,28,46,0.06)',
  },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: '#0D1C2E' },
  status: { fontSize: 12, lineHeight: 17, color: '#475569' },
});
