export type ChartPoint = { x: number; y: number };

export function chartCoordinates(
  values: number[],
  width = 320,
  height = 140,
): ChartPoint[] {
  if (values.length === 0) return [];
  const padX = 16;
  const padY = 16;
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    const bump = Math.max(1, Math.abs(min) * 0.05);
    min -= bump;
    max += bump;
  } else {
    const pad = (max - min) * 0.12;
    min -= pad;
    max += pad;
  }
  const span = max - min;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  return values.map((value, index) => {
    const x =
      values.length === 1 ? width / 2 : padX + (innerW * index) / (values.length - 1);
    const y = padY + ((max - value) / span) * innerH;
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  });
}
