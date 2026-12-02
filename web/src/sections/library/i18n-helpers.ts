/** Slavic plural: one (1, 21…), few (2–4, 22–24…), many. */
export const slavic = (n: number, one: string, few: string, many: string) => {
  const d = n % 10, h = n % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
};

export const order = (qs: number[], then: string) =>
  qs.length === 1 ? `q${qs[0]}` : `${qs.slice(0, -1).map((q) => `q${q}`).join(', ')}${qs.length > 2 ? ',' : ''} ${then} q${qs.at(-1)}`;
