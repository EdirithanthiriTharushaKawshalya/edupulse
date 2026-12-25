import { expect, test } from "vitest";
import { calculateMarkingTotal } from "../../apps/web/src/features/marking/domain/marking-totals";
import { createAttemptOrder, scoreAttempt } from "../../apps/web/src/features/packages/domain/mcq-attempt";
import { validatePdfEnvelope } from "../../apps/web/src/features/submissions/domain/pdf-envelope";

test("marking totals exclude unselected questions and count selected unanswered questions as zero", () => {
  const items = [
    { id: "one", maximumHundredths: 300, included: true, requiresLossReason: false },
    { id: "two", maximumHundredths: 200, included: true, requiresLossReason: true, explanationRequiredFor: ["PRO_OTHER_PROCESS_ISSUE"] },
    { id: "alt", maximumHundredths: 200, included: false, requiresLossReason: false },
  ];
  expect(calculateMarkingTotal(items, [
    { itemId: "one", scoreHundredths: 250 },
    { itemId: "two", scoreHundredths: 0, errorCode: "PRO_OTHER_PROCESS_ISSUE", explanation: "Unanswered" },
  ])).toEqual({ earned: 250, available: 500 });
  expect(() => calculateMarkingTotal(items, [{ itemId: "alt", scoreHundredths: 200 }])).toThrow("ineligible");
  expect(() => calculateMarkingTotal(items, [{ itemId: "two", scoreHundredths: 0 }])).toThrow("lost-mark reason");
});

test("student MCQ order omits answer keys and unfinished submission needs acknowledgement", () => {
  const questions = Array.from({ length: 10 }, (_, i) => ({
    id: `q${i}`, optionIds: ["a", "b", "c"], correctOptionId: "b",
  }));
  const order = createAttemptOrder(questions);
  expect(new Set(order.map((entry) => entry.questionId)).size).toBe(10);
  expect(order.every((entry) => !("correctOptionId" in entry) && new Set(entry.optionIds).size === 3)).toBe(true);
  const answers = new Map([["q0", "b"], ["q1", "a"]]);
  expect(() => scoreAttempt(questions, answers, false)).toThrow("acknowledgement");
  expect(scoreAttempt(questions, answers, true)).toEqual({ correct: 1, total: 10, percent: 10 });
});

test("an upload must have a plausible PDF header before scanning", () => {
  expect(() => validatePdfEnvelope(new TextEncoder().encode("%PDF-1.7 data"))).not.toThrow();
  expect(() => validatePdfEnvelope(new TextEncoder().encode("not a PDF"))).toThrow("PDF header");
});
