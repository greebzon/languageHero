import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TIERS, type Tier } from '@lingvohero/contracts';

/*
 * The tier the child last looked at on the home screen and the tiers whose opening was already
 * celebrated. Per-device conveniences only: storage may be missing (private web window), so every
 * read and write is guarded and the screen works without them.
 */
const choiceKey = (account: string, language: string) => `lingvohero.tier.${account}.${language}`;
const seenKey = (account: string) => `lingvohero.tiersSeen.${account}`;
const isTier = (value: unknown): value is Tier => TIERS.includes(value as Tier);

/** The chosen tier (null until the child picks one) and the tiers already celebrated. */
export function useTierChoice(account: string, language: string) {
  const [chosen, setChosen] = useState<Tier | null>(null);
  const [seen, setSeen] = useState<string[] | null>(null);
  useEffect(() => {
    let alive = true;
    setChosen(null);
    void (async () => {
      let saved: string | null = null;
      let celebrated: string[] = [];
      try {
        saved = await AsyncStorage.getItem(choiceKey(account, language));
        const raw = await AsyncStorage.getItem(seenKey(account));
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) celebrated = parsed.filter((x) => typeof x === 'string');
      } catch {
        // No storage: nothing remembered, nothing celebrated twice within this run.
      }
      if (!alive) return;
      setChosen(isTier(saved) ? saved : null);
      setSeen(celebrated);
    })();
    return () => {
      alive = false;
    };
  }, [account, language]);
  const choose = useCallback(
    (tier: Tier) => {
      setChosen(tier);
      AsyncStorage.setItem(choiceKey(account, language), tier).catch(() => {});
    },
    [account, language],
  );
  const markSeen = useCallback(
    (tiers: Tier[]) => {
      setSeen((current) => {
        const next = [...new Set([...(current ?? []), ...tiers.map((t) => `${language}:${t}`)])];
        AsyncStorage.setItem(seenKey(account), JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    [account, language],
  );
  /** null while storage is being read: nothing is celebrated before it is known. */
  const wasSeen = seen && ((tier: Tier) => seen.includes(`${language}:${tier}`));
  return { chosen, choose, wasSeen, markSeen };
}
