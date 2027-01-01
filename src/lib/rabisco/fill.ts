// The paint bucket, on the raw pixels of the paper (RGBA). Scanline flood fill: paints everything connected to the
// clicked pixel whose color is close to it.

/** How different (sum of the three channels) a pixel may be from the clicked one: swallows the soft edge of the strokes. */
export const FILL_TOLERANCE = 96;

export function floodFill(data: Uint8ClampedArray, w: number, h: number, x: number, y: number, rgb: readonly [number, number, number], tolerance = FILL_TOLERANCE): boolean {
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  const start = (y * w + x) * 4;
  const [r0, g0, b0] = [data[start], data[start + 1], data[start + 2]];
  if (r0 === rgb[0] && g0 === rgb[1] && b0 === rgb[2]) return false;

  const done = new Uint8Array(w * h);
  const matches = (i: number) => {
    if (done[i]) return false;
    const p = i * 4;
    return Math.abs(data[p] - r0) + Math.abs(data[p + 1] - g0) + Math.abs(data[p + 2] - b0) <= tolerance;
  };
  const stack = [y * w + x];
  while (stack.length > 0) {
    const seed = stack.pop()!;
    if (!matches(seed)) continue;
    const row = Math.floor(seed / w) * w;
    let left = seed;
    while (left > row && matches(left - 1)) left--;
    let right = seed;
    while (right < row + w - 1 && matches(right + 1)) right++;
    for (let i = left; i <= right; i++) {
      done[i] = 1;
      const p = i * 4;
      data[p] = rgb[0];
      data[p + 1] = rgb[1];
      data[p + 2] = rgb[2];
      data[p + 3] = 255;
    }
    for (const next of [-w, w]) {
      let open = false;
      for (let i = left + next; i <= right + next; i++) {
        if (i < 0 || i >= w * h) break;
        const m = matches(i);
        if (m && !open) stack.push(i);
        open = m;
      }
    }
  }
  return true;
}

export const hexToRgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
