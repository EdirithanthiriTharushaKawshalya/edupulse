export type MarkingItem = {
  id: string;
  maximumHundredths: number;
  included: boolean;
  requiresLossReason: boolean;
  explanationRequiredFor?: readonly string[];
};

export type MarkingEntry = {
  itemId: string;
  scoreHundredths: number;
  errorCode?: string;
  explanation?: string;
};

export function calculateMarkingTotal(items: readonly MarkingItem[], entries: readonly MarkingEntry[]) {
  const eligible = new Map(items.filter((item) => item.included).map((item) => [item.id, item]));
  const seen = new Set<string>();
  let earned = 0;
  let available = 0;

  for (const entry of entries) {
    const item = eligible.get(entry.itemId);
    if (!item || seen.has(entry.itemId)) throw new Error("Duplicate or ineligible marking entry.");
    if (!Number.isSafeInteger(item.maximumHundredths) || item.maximumHundredths <= 0
      || !Number.isSafeInteger(entry.scoreHundredths) || entry.scoreHundredths < 0
      || entry.scoreHundredths > item.maximumHundredths) {
      throw new Error("Mark is outside the configured range.");
    }
    if (entry.errorCode && item.explanationRequiredFor?.includes(entry.errorCode) && !entry.explanation?.trim()) throw new Error("Explain the Other error.");
    if (item.requiresLossReason && entry.scoreHundredths < item.maximumHundredths
      && (!entry.errorCode || entry.errorCode === "NOE_NO_ERROR")) throw new Error("A lost-mark reason is required.");
    available += item.maximumHundredths;
    earned += entry.scoreHundredths;
    seen.add(entry.itemId);
  }
  if (!eligible.size || seen.size !== eligible.size || !Number.isSafeInteger(available)) {
    throw new Error("Complete each selected marking item before submission.");
  }
  return { earned, available };
}
