/** One colour per ratio, shared by the arcs in the scene and the table beside them. */
const COLORS = ["#ffb86b", "#7cc7ff", "#ff8fa3", "#9be28f", "#c9a7ff", "#f4e285"];

export function resonanceColor([p, q]: readonly [number, number]): string {
  // 2:1 and 3:2, by far the commonest, land on the two most distinct colours.
  return COLORS[(p * q + Math.abs(p - q) - 3 + COLORS.length * 4) % COLORS.length]!;
}
