import { parsePlace, provisionalZones, type Place } from '../places.js';
import type { GenerationMechanic } from './types.js';
import { clip } from './util.js';

/* «Положи на место»: the model writes the instruction, the places (the right one first) and the
   scene; the server asks for the scene's picture, a recording of the instruction and, once the
   scene is drawn, the zones of the places (stage `zones`). The item is the word's own picture. */
export const placeIt: GenerationMechanic<'place-it'> = {
  effort: 3,
  label:
    'place-it (hear an instruction like "Put the ball under the table" and drag the thing there)',
  rules:
    'sentence = an instruction in the language being learned, like "Put the ball under the table", where the thing is wordKey; places = 2–3 places written "<on|under|in|next to> the <object>": the first is where the instruction says, the others use other objects or prepositions; objects are simple furniture or containers (table, chair, bed, box, basket, shelf) that are in the scene; scenes = [one English description of the scene: a simple room with exactly those objects and nothing on, under or in them]; wordKey = the thing to put (a lesson word); choiceKeys = []; pairKeys = []; distractorLetters = ""; variant = ""; replies = [].',
  build(item, ctx) {
    const wordId = ctx.key(item.wordKey);
    if (!wordId) return `refers to unknown word "${item.wordKey}"`;
    const instruction = clip(item.sentence.replace(/\s+/g, ' '), 120);
    if (!instruction) return '(place) needs an instruction';
    const places: Place[] = [];
    for (const text of item.places) {
      const place = parsePlace(text);
      if (
        place &&
        !places.some((p) => p.preposition === place.preposition && p.object === place.object)
      )
        places.push(place);
    }
    if (places.length < 2 || !parsePlace(item.places[0] ?? ''))
      return '(place) needs the right place first and at least one other, like "under the table"';
    const objects = [...new Set(places.map((p) => p.object))];
    const setting = clip(item.scenes[0] ?? '', 300) || 'A simple, tidy children’s room';
    const sceneImageId = ctx.scene(
      `${setting}. It clearly shows ${objects.map((o) => `a ${o}`).join(', ')}, well apart from each other, with empty space on, under, in and next to them. There is no ${ctx.word(wordId).spelling} anywhere in the picture.`,
    );
    ctx.locate(sceneImageId, places.slice(0, 4));
    return {
      id: ctx.id,
      type: 'place-it',
      prompt: ctx.prompt,
      hint: ctx.hint,
      instruction,
      audioId: ctx.speech(instruction),
      sceneImageId,
      itemImageId: `${wordId}-image`,
      zones: provisionalZones(Math.min(places.length, 4)),
      answerId: 'z1',
      wordIds: [wordId],
    };
  },
  fake: (i, word) => ({
    prompt: `Положи на место ${i + 1}`,
    hint: 'Куда просит положить Тим?',
    wordKey: word,
    choiceKeys: [],
    pairKeys: [],
    distractorLetters: '',
    variant: '',
    sentence: `Put the ${word} under the table`,
    places: ['under the table', 'in the box', 'on the bed'],
    scenes: ['A cosy room'],
  }),
};
