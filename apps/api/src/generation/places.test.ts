import test from 'node:test';
import assert from 'node:assert/strict';
import { zoneBoxSchema } from '@lingvohero/contracts';
import { parsePlace, provisionalZones, zoneFor, zonesFrom } from './places.js';

test('places are read as «<preposition> the <object>»', () => {
  assert.deepEqual(parsePlace('under the table'), { preposition: 'under', object: 'table' });
  assert.deepEqual(parsePlace('Next to the big box.'), {
    preposition: 'next to',
    object: 'big box',
  });
  assert.deepEqual(parsePlace('in a basket'), { preposition: 'in', object: 'basket' });
  assert.equal(parsePlace('behind the door'), null);
  assert.equal(parsePlace('on'), null);
});

test('zones follow the object: on above it, under in its lower part, next to beside it', () => {
  const table = { x: 0.3, y: 0.4, w: 0.4, h: 0.3 };
  const on = zoneFor('on', table);
  assert.ok(on.y < table.y && on.y + on.h > table.y && on.y + on.h < table.y + table.h / 2 + 0.01);
  const under = zoneFor('under', table);
  assert.ok(under.y > table.y + table.h / 2 && under.x >= table.x);
  const next = zoneFor('next to', table);
  assert.ok(next.x >= table.x + table.w - 1e-9);
  // Near the right edge «next to» goes to the left; every zone stays inside the scene.
  const edge = zoneFor('next to', { x: 0.75, y: 0.2, w: 0.25, h: 0.3 });
  assert.ok(edge.x + edge.w <= 0.75 + 1e-9);
  for (const box of [on, under, next, edge, zoneFor('on', { x: 0, y: 0, w: 0.2, h: 0.2 })])
    assert.ok(zoneBoxSchema.safeParse(box).success && box.x + box.w <= 1 && box.y + box.h <= 1);
});

test('the right place must be found; missing or overlapping wrong places drop out', () => {
  const objects = {
    objects: [
      { name: 'table', found: true, box: { x: 0.1, y: 0.4, w: 0.4, h: 0.3 } },
      { name: 'box', found: true, box: { x: 0.65, y: 0.6, w: 0.2, h: 0.2 } },
      { name: 'bed', found: false, box: { x: 0, y: 0, w: 0, h: 0 } },
    ],
  };
  const places = [
    { preposition: 'under', object: 'table' },
    { preposition: 'in', object: 'box' },
    { preposition: 'on', object: 'bed' },
  ] as const;
  const result = zonesFrom([...places], objects);
  assert.ok(result.zones);
  assert.deepEqual(
    result.zones.map((z) => z.id),
    ['z1', 'z2'],
  );
  assert.equal(result.answerId, 'z1');
  const lost = zonesFrom([{ preposition: 'on', object: 'bed' }, ...places], objects);
  assert.equal(lost.zones, null);
  assert.equal(provisionalZones(3).length, 3);
  assert.ok(provisionalZones(4).every((z) => zoneBoxSchema.safeParse(z.box).success));
});
