import { sentenceKey } from '@lingvohero/contracts';
import type { GenerationMechanic } from './types.js';
import { clip, shuffle } from './util.js';

/* «Ответь Тиму»: the model writes Тим's question and the replies (the right one first); the
   server asks for a recording of every line and shuffles the replies. */
export const dialogue: GenerationMechanic<'dialogue'> = {
  effort: 2,
  label: 'dialogue (Тим asks a short question; the child picks the reply that answers it)',
  rules:
    'sentence = a short wh-question Тим asks the child in the language being learned, built on known words (like "What colour is the apple?", "Where is the cat?", "What can a fish do?"); never a yes/no question; replies = exactly 3 short replies in that language: the first answers the question correctly, the other two are natural sentences that are NOT possible answers to it at all (they answer a different question or talk about another thing, e.g. "I like milk", "It is a dog"), all different; wordKey = a word the question is about; choiceKeys = []; pairKeys = []; distractorLetters = ""; variant = ""; scenes = [].',
  build(item, ctx) {
    const wordId = ctx.key(item.wordKey);
    if (!wordId) return `refers to unknown word "${item.wordKey}"`;
    const question = clip(item.sentence.replace(/\s+/g, ' '), 120);
    if (!question) return '(dialogue) needs a question';
    const replies = item.replies
      .map((r) => clip(r.replace(/\s+/g, ' '), 80))
      .filter((r, i, all) => r && all.findIndex((x) => sentenceKey(x) === sentenceKey(r)) === i)
      .slice(0, 4);
    if (replies.length < 2) return '(dialogue) needs at least 2 different replies';
    return {
      id: ctx.id,
      type: 'dialogue',
      prompt: ctx.prompt,
      hint: ctx.hint,
      question,
      audioId: ctx.speech(question),
      replies: shuffle(
        replies.map((text, i) => ({ id: `r${i + 1}`, text, audioId: ctx.speech(text) })),
        ctx.seed,
      ),
      answerId: 'r1',
      wordIds: [wordId],
    };
  },
  fake: (i, word) => ({
    prompt: `Ответь Тиму ${i + 1}`,
    hint: 'Какой ответ подходит к вопросу?',
    wordKey: word,
    choiceKeys: [],
    pairKeys: [],
    distractorLetters: '',
    variant: '',
    sentence: `Is it a ${word}?`,
    replies: [`Yes, it is a ${word}`, 'I like red', 'It is Monday'],
  }),
};
