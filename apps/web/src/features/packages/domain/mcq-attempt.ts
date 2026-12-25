import { randomInt } from "node:crypto";

type BankQuestion = {
  id: string;
  optionIds: readonly string[];
  correctOptionId: string;
};

function shuffled<T>(values: readonly T[]) {
  const result = [...values];
  for (let last = result.length - 1; last > 0; last -= 1) {
    const index = randomInt(last + 1);
    [result[last], result[index]] = [result[index], result[last]];
  }
  return result;
}

export function createAttemptOrder(bank: readonly BankQuestion[]) {
  if (bank.length < 10 || new Set(bank.map(({ id }) => id)).size !== bank.length) {
    throw new Error("Ten distinct active questions are required.");
  }
  for (const question of bank) {
    const options = new Set(question.optionIds);
    if (options.size < 2 || options.size !== question.optionIds.length || !options.has(question.correctOptionId)) {
      throw new Error("Each question needs distinct options and one correct answer.");
    }
  }
  return shuffled(bank).slice(0, 10).map(({ id, optionIds }) => ({
    questionId: id,
    optionIds: shuffled(optionIds),
  }));
}

export function scoreAttempt(
  questions: readonly BankQuestion[],
  answers: ReadonlyMap<string, string>,
  acknowledgedUnanswered: boolean,
) {
  const ids = new Set(questions.map(({ id }) => id));
  if (questions.length !== 10 || ids.size !== 10 || [...answers.keys()].some((id) => !ids.has(id))) {
    throw new Error("Invalid attempt snapshot.");
  }
  if (answers.size !== 10 && !acknowledgedUnanswered) throw new Error("Unanswered questions require acknowledgement.");
  let correct = 0;
  for (const question of questions) {
    const answer = answers.get(question.id);
    if (answer !== undefined && !question.optionIds.includes(answer)) throw new Error("Invalid option for this question.");
    if (answer === question.correctOptionId) correct += 1;
  }
  return { correct, total: questions.length, percent: correct * 10 };
}
