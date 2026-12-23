import { PRESETS } from "@/lib/presets";
import { traceOrbits } from "@/lib/presets/orbit-trace";

describe("scenario thumbnails", () => {
  it.each(PRESETS.map((preset) => [preset.id, preset] as const))("%s draws finite, moving paths", (_, preset) => {
    const paths = traceOrbits(preset);
    expect(paths.length).toBeGreaterThan(0);
    for (const { points } of paths) expect(points.every(Number.isFinite)).toBe(true);
    // Something has to cross a visible part of the picture.
    const longest = Math.max(
      ...paths.map(({ points }) => {
        const xs = points.filter((_v, i) => i % 2 === 0);
        return Math.max(...xs) - Math.min(...xs);
      })
    );
    expect(longest).toBeGreaterThan(0.15);
  });
});
