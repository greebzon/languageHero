import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { defaultContentRoot, readCatalog, readLesson } from '../content.js';
import { FAKE_MEDIA_MAX_BYTES, fakePng, fakeWav, isFakeMedia } from './fake-media.js';

const picture = (width: number, height: number, at: (x: number, y: number) => number[]) =>
  sharp(
    Buffer.from(
      Array.from({ length: width * height }, (_, i) => at(i % width, Math.floor(i / width))).flat(),
    ),
    { raw: { width, height, channels: 3 } },
  )
    .png()
    .toBuffer();

test('everything the fake provider makes is recognised, re-encoded copies too', async () => {
  for (let i = 0; i < 150; i += 1) {
    const beep = fakeWav(`word ${i}`);
    assert.equal(beep.length, FAKE_MEDIA_MAX_BYTES);
    assert.ok(isFakeMedia(beep), `beep ${i}`);
    for (const [w, h] of [
      [96, 96],
      [144, 96],
      [96, 144],
    ] as const) {
      const square = fakePng(`word ${i}`, w, h);
      assert.ok(square.length < FAKE_MEDIA_MAX_BYTES);
      assert.ok(isFakeMedia(square), `picture ${i} ${w}×${h}`);
    }
  }
  const copy = await sharp(fakePng('ball')).png({ palette: true, quality: 90 }).toBuffer();
  assert.ok(isFakeMedia(copy));
});

test('small real files are not taken for placeholders', async () => {
  const white = await picture(96, 96, () => [255, 255, 255]);
  const flat = await picture(96, 96, () => [36, 103, 10]);
  const upright = await picture(96, 96, (x) => (x % 16 < 8 ? [36, 103, 10] : [60, 127, 34]));
  for (const png of [white, flat, upright]) assert.equal(isFakeMedia(png), false);
  const silence = fakeWav('fox');
  silence.fill(0, 44);
  assert.equal(isFakeMedia(silence), false);
  const noise = fakeWav('fox');
  for (let i = 44; i < noise.length; i += 2) noise.writeInt16LE(((i * 7919) % 20011) - 10005, i);
  assert.equal(isFakeMedia(noise), false);
  assert.equal(isFakeMedia(Buffer.from('not a picture')), false);
});

// Striped squares reached children twice before releases were checked for them.
test('the published catalog holds no placeholder pictures or beeps', async () => {
  const catalog = await readCatalog();
  const paths = new Map<string, string>();
  for (const course of [...catalog.courses, ...(catalog.previews ?? [])])
    if (course.cover) paths.set(course.cover.path, `${course.id} cover`);
  for (const ref of catalog.courses.flatMap((c) => c.lessons))
    for (const m of (await readLesson(defaultContentRoot, ref.id, ref.version)).media)
      paths.set(m.path, `${ref.id} ${m.id}`);
  assert.ok(paths.size > 100);
  const found: string[] = [];
  for (const [path, user] of paths)
    if (isFakeMedia(await readFile(join(defaultContentRoot, 'media', path.split('/').pop()!))))
      found.push(user);
  assert.deepEqual(found, []);
});
