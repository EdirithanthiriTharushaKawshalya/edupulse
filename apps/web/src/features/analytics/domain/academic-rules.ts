import { z } from "zod";

const mark = z.number().int().nonnegative().max(100_000_000);
const evidence = z.object({ earned: mark, available: mark.positive() })
  .refine(({ earned, available }) => earned <= available);

export type AcademicEvidence = z.infer<typeof evidence>;

function atLeast(earned: bigint, available: bigint, minimum: bigint) {
  return earned * BigInt(100) >= available * minimum;
}

export function performanceCategory(window: AcademicEvidence) {
  const { earned, available } = evidence.parse(window);
  if (available > 1000) throw new Error("Current evidence window exceeds ten marks.");
  if (available < 500) return "INSUFFICIENT_EVIDENCE";
  const numerator = BigInt(earned);
  const denominator = BigInt(available);
  if (atLeast(numerator, denominator, BigInt(85))) return "EXCELLENT";
  if (atLeast(numerator, denominator, BigInt(70))) return "STRONG";
  if (atLeast(numerator, denominator, BigInt(50))) return "DEVELOPING";
  if (atLeast(numerator, denominator, BigInt(30))) return "WEAK";
  return "CRITICAL";
}

export function questionDifficulty(eligibleScores: AcademicEvidence[]) {
  if (eligibleScores.length < 10) return "INSUFFICIENT_EVIDENCE";
  let earned = BigInt(0);
  let available = BigInt(0);
  for (const row of eligibleScores) {
    const score = evidence.parse(row);
    earned += BigInt(score.earned);
    available += BigInt(score.available);
  }
  if (atLeast(earned, available, BigInt(80))) return "VERY_EASY";
  if (atLeast(earned, available, BigInt(65))) return "EASY";
  if (atLeast(earned, available, BigInt(45))) return "MODERATE";
  if (atLeast(earned, available, BigInt(25))) return "DIFFICULT";
  return "VERY_DIFFICULT";
}

