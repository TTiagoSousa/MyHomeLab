/** Média, mínimo e máximo dos valores entre from e to (null sem pontos). */
export function pointStats(
  points: [number, number][],
  from: number,
  to: number,
) {
  const values = points
    .filter(([at]) => at >= from && at <= to)
    .map(([, value]) => value);
  if (!values.length) return null;
  return {
    avg: Math.round(
      values.reduce((sum, value) => sum + value, 0) / values.length,
    ),
    min: Math.min(...values),
    max: Math.max(...values),
  };
}
