import { z } from 'zod';
import type { ZoneBox } from '@lingvohero/contracts';

/*
 * «Положи на место» (place-it): where the places of a generated scene are. The model names the
 * places as «<preposition> the <object>» (the right one first); the scene is drawn; a vision
 * call finds the objects on it; the zone of each place is derived from its object's box here.
 * Until the scene exists the draft holds provisional zones, so the material check passes.
 */
export const PREPOSITIONS = ['on', 'under', 'in', 'next to'] as const;
export type Preposition = (typeof PREPOSITIONS)[number];
export type Place = { preposition: Preposition; object: string };

/** «under the table» → { under, table }; null for anything else. */
export function parsePlace(text: string): Place | null {
  const clean = text
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const preposition = [...PREPOSITIONS]
    .sort((a, b) => b.length - a.length)
    .find((p) => clean.startsWith(`${p} `));
  if (!preposition) return null;
  const object = clean
    .slice(preposition.length)
    .replace(/^ (the|a|an) /, ' ')
    .trim();
  return object && object.split(' ').length <= 3 ? { preposition, object } : null;
}

/** The answer of the vision call: a box for every object asked about, or not found. */
export const sceneObjectsSchema = z.object({
  objects: z.array(
    z.object({
      name: z.string(),
      found: z.boolean(),
      box: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
    }),
  ),
});
export type SceneObjects = z.infer<typeof sceneObjectsSchema>;

const MIN = 0.1;
const clampBox = (b: ZoneBox): ZoneBox => {
  const w = Math.min(1, Math.max(MIN, b.w));
  const h = Math.min(1, Math.max(MIN, b.h));
  return {
    x: Math.min(1 - w, Math.max(0, b.x)),
    y: Math.min(1 - h, Math.max(0, b.y)),
    w,
    h,
  };
};
const round = (b: ZoneBox): ZoneBox => ({
  x: Math.round(b.x * 1000) / 1000,
  y: Math.round(b.y * 1000) / 1000,
  w: Math.round(b.w * 1000) / 1000,
  h: Math.round(b.h * 1000) / 1000,
});

/** Where the item goes for a preposition, from the box of its object. */
export function zoneFor(preposition: Preposition, o: ZoneBox): ZoneBox {
  switch (preposition) {
    case 'on':
      // On top: the upper part of the object and a little above it. A bed's box starts at its
      // headboard, so a band above the box would land on the wall.
      return clampBox({ x: o.x + o.w * 0.15, y: o.y - o.h * 0.15, w: o.w * 0.7, h: o.h * 0.5 });
    case 'under':
      // Beneath: the lower part of the object's box (under a table, a bed, a chair).
      return clampBox({ x: o.x + o.w * 0.2, y: o.y + o.h * 0.55, w: o.w * 0.6, h: o.h * 0.45 });
    case 'in':
      return clampBox({ x: o.x + o.w * 0.2, y: o.y + o.h * 0.2, w: o.w * 0.6, h: o.h * 0.6 });
    case 'next to': {
      // Beside it, on whichever side has room.
      const w = Math.max(MIN, Math.min(o.w * 0.6, 0.3));
      const right = o.x + o.w + w <= 1;
      return clampBox({ x: right ? o.x + o.w : o.x - w, y: o.y + o.h * 0.3, w, h: o.h * 0.6 });
    }
  }
}

function overlap(a: ZoneBox, b: ZoneBox) {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (w * h) / Math.min(a.w * a.h, b.w * b.h);
}

export type ZonesResult =
  { zones: { id: string; box: ZoneBox }[]; answerId: string } | { zones: null; reason: string };

/**
 * The zones of the places on the scene: the right place (first) must be found; a wrong place
 * whose object is missing, or whose zone covers another one, is left out. At least two remain.
 */
export function zonesFrom(places: Place[], found: SceneObjects): ZonesResult {
  const boxOf = (object: string) => {
    const hit = found.objects.find(
      (o) => o.found && o.name.toLowerCase().includes(object) && o.box.w > 0 && o.box.h > 0,
    );
    return hit ? clampBox(hit.box) : null;
  };
  const zones: { id: string; box: ZoneBox }[] = [];
  for (const [i, place] of places.entries()) {
    const object = boxOf(place.object);
    if (!object) {
      if (i === 0) return { zones: null, reason: `на картинке не нашлось «${place.object}»` };
      continue;
    }
    const box = round(zoneFor(place.preposition, object));
    if (zones.some((z) => overlap(z.box, box) > 0.35)) continue;
    zones.push({ id: `z${i + 1}`, box });
  }
  if (zones.length < 2) return { zones: null, reason: 'на картинке меньше двух разных мест' };
  return { zones, answerId: 'z1' };
}

/** Zones for the draft before the scene is drawn: places side by side along the bottom. */
export function provisionalZones(count: number) {
  const w = 0.9 / count;
  return Array.from({ length: count }, (_, i) => ({
    id: `z${i + 1}`,
    box: round({ x: 0.05 + i * w, y: 0.6, w: w * 0.9, h: 0.3 }),
  }));
}
