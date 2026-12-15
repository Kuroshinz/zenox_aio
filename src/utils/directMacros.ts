export function directMacros(protein: string, carbs: string, fat: string) {
  const [p, c, f] = [protein, carbs, fat].map(raw =>
    /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(raw) ? Number(raw.replace(',', '.')) : NaN
  );
  const kcal = Math.round(p * 4 + c * 4 + f * 9);
  return Number.isSafeInteger(kcal) && (p > 0 || c > 0 || f > 0) ? { p, c, f, kcal } : null;
}
