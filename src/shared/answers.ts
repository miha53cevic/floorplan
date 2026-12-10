// How an answer reads, for the drawer, the Build it dialog and `listen`. Pure: the page bundles it.
import type { Answer, Answers, Decision } from './types.ts';

/** An answer as its values: none, one, or a multi's several. */
export const asList = (answer: Answer | undefined): string[] =>
  answer === undefined ? [] : Array.isArray(answer) ? answer : [answer];

export const hasAnswer = (answer: Answer | undefined): boolean =>
  Array.isArray(answer) ? answer.length > 0 : Boolean(answer?.trim());

const same = (a: Answer | undefined, b: Answer | undefined): boolean => {
  if (!hasAnswer(a) || !hasAnswer(b)) return hasAnswer(a) === hasAnswer(b);
  const norm = (answer: Answer) => (Array.isArray(answer) ? [...answer].sort().join('\n') : answer.trim());
  return norm(a!) === norm(b!);
};

/**
 * The decisions answered since the last send: what's new to send. Every send still carries all the
 * answers; this is only what Send counts.
 */
export const changedAnswers = (decisions: Decision[], answers: Answers, sent: Answers): Decision[] =>
  decisions.filter((decision) => hasAnswer(answers[decision.id]) && !same(answers[decision.id], sent[decision.id]));

/** The required decisions the reader hasn't answered: while there are any, Build it waits (dialog and server alike). */
export const openRequired = (decisions: Decision[], answers: Answers): Decision[] =>
  decisions.filter((decision) => decision.required && !hasAnswer(answers[decision.id]));

/** The answer by its options' labels (a value with no option, free text, is itself); null when empty. */
export function answerLabel(decision: Decision, answer: Answer | undefined): string | null {
  if (!hasAnswer(answer)) return null;
  return asList(answer)
    .map((value) => decision.options.find((option) => option.value === value)?.label ?? value)
    .map((label) => label.replace(/\s+/g, ' ').trim())
    .join('; ');
}
