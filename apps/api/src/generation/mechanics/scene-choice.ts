import type { GenerationMechanic } from './types.js';
import { clip, shuffle } from './util.js';

/* «Какая картинка?»: the model writes the phrase and describes the scenes (the right one first,
   the others change one detail each); the server asks for a recording of the phrase and a
   picture of every scene, and shuffles the scenes. */
export const sceneChoice: GenerationMechanic<'scene-choice'> = {
  effort: 3,
  label:
    'scene-choice (hear a short phrase, pick which of 3 pictures it describes; the pictures differ in one detail)',
  rules:
    'sentence = a short phrase (2–6 words) in the language being learned built on known words, like "a small green frog" or "the cat is under the table"; scenes = exactly 3 short English picture descriptions: the first shows exactly what the phrase says, each of the other two changes ONE detail that the phrase names (its size, colour, number, place or action word) so the phrase is false for that picture, e.g. for "a small ball" a big ball, never a small ball of another colour; everything else is described identically in all three; when the detail is size, every scene includes the same reference object (like a toy block) next to the thing so its size can be judged; wordKey = the main word of the phrase; choiceKeys = other words of the phrase (may be []); pairKeys = []; distractorLetters = ""; variant = ""; replies = [].',
  build(item, ctx) {
    const wordId = ctx.key(item.wordKey);
    if (!wordId) return `refers to unknown word "${item.wordKey}"`;
    const phrase = clip(item.sentence.replace(/\s+/g, ' '), 120);
    if (!phrase || phrase.split(' ').length > 8)
      return `(scene) needs a short phrase, got "${item.sentence}"`;
    const scenes = [...new Set(item.scenes.map((s) => clip(s, 300)).filter(Boolean))];
    if (scenes.length < 2) return '(scene) needs at least 2 different scene descriptions';
    const options = scenes.slice(0, 4).map((prompt, i) => ({
      id: `s${i + 1}`,
      imageId: ctx.scene(prompt),
    }));
    const wordIds = [
      ...new Set([wordId, ...item.choiceKeys.flatMap((k) => ctx.key(k) ?? [])]),
    ].slice(0, 6);
    return {
      id: ctx.id,
      type: 'scene-choice',
      prompt: ctx.prompt,
      hint: ctx.hint,
      phrase,
      audioId: ctx.speech(phrase),
      options: shuffle(options, ctx.seed),
      answerId: 's1',
      wordIds,
    };
  },
  fake: (i, word) => ({
    prompt: `Найди картинку ${i + 1}`,
    hint: 'Послушай всю фразу!',
    wordKey: word,
    choiceKeys: [],
    pairKeys: [],
    distractorLetters: '',
    variant: '',
    sentence: `a big ${word}`,
    scenes: [`a big ${word}`, `a small ${word}`, `two ${word}s`],
  }),
};
