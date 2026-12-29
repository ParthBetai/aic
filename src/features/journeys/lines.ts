/** Sizes of the board, in pixels at the usual text size. The style sheet uses the same ones. */
export const ROW_HEIGHT = 68;
export const GAP_WIDTH = 40;
const CORNER = 10;

/** The middle of row `index` when `count` rows share a column evenly. */
export const middleOf = (index: number, count: number, height: number): number => ((index + 0.5) * height) / count;

/** A line across the gap between two columns: out, round a corner, along, round a corner, and in. */
export function bend(from: number, to: number, x: number): string {
  const corner = Math.min(CORNER, Math.abs(to - from) / 2);
  if (corner < 1) return `M0 ${from}H${GAP_WIDTH}`;
  const way = Math.sign(to - from) * corner;
  return `M0 ${from}H${x - corner}Q${x} ${from} ${x} ${from + way}V${to - way}Q${x} ${to} ${x + corner} ${to}H${GAP_WIDTH}`;
}

const NOTCH = { height: 76, corner: 36 };

/** The outline cut out of the top edge of the board, where the people sit. */
export function notchOutline(width: number): string {
  const { height, corner: c } = NOTCH;
  const right = c + width;
  const arc = (sweep: 0 | 1, x: number, y: number) => `A${c} ${c} 0 0 ${sweep} ${x} ${y}`;
  const path = `M0 0${arc(1, c, c)}V${height - c}${arc(0, 2 * c, height)}H${right - c}${arc(0, right, height - c)}V${c}${arc(1, right + c, 0)}Z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${right + c}" height="${height}"><path d="${path}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
