export type Criterion = { id: string; label: string; maxScore: number; weight: number };

/** Weighted score normalised to 0–100. Returns null until every criterion is scored. */
export function computeTotal(criteria: Criterion[], scores: Record<string, unknown>): number | null {
  if (criteria.length === 0) return null;
  let weighted = 0;
  let weightSum = 0;
  for (const c of criteria) {
    const s = scores[c.id];
    if (typeof s !== "number" || !Number.isInteger(s) || s < 1 || s > c.maxScore) return null;
    const w = c.weight > 0 ? c.weight : 1;
    weighted += (s / c.maxScore) * w;
    weightSum += w;
  }
  return Math.round((weighted / weightSum) * 1000) / 10;
}

export function average(nums: Array<number | null | undefined>): number | null {
  const xs = nums.filter((n): n is number => typeof n === "number");
  if (!xs.length) return null;
  return Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
}

export function stdev(nums: number[]): number | null {
  if (nums.length < 2) return null;
  const m = nums.reduce((a, b) => a + b, 0) / nums.length;
  return Math.round(Math.sqrt(nums.reduce((a, b) => a + (b - m) ** 2, 0) / (nums.length - 1)) * 10) / 10;
}

export type Adjustment = { id?: string; type: "DEDUCT" | "ZERO"; points: number; reason: string };

/**
 * Final (ranked) score = reviewer average, minus deductions, or 0 if zeroed out.
 * Reviewer scores themselves are never modified — this is computed on read.
 */
export function finalScore(
  avg: number | null,
  adjustments: Adjustment[],
  ai: { max: number | null; threshold: number | null; exempt: boolean },
) {
  const autoZero = ai.threshold !== null && ai.max !== null && !ai.exempt && ai.max >= ai.threshold;
  const manualZero = adjustments.some((a) => a.type === "ZERO");
  const deduction = Math.round(adjustments.filter((a) => a.type === "DEDUCT").reduce((s, a) => s + a.points, 0) * 10) / 10;
  const zeroed = autoZero || manualZero;
  let final: number | null;
  if (zeroed) final = 0;
  else if (avg === null) final = null;
  else final = Math.max(0, Math.round((avg - deduction) * 10) / 10);
  return { final, zeroed, autoZero, manualZero, deduction, adjusted: zeroed || deduction > 0 };
}
