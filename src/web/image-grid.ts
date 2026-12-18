export type Point = { x: number; y: number };
export type Reading = { value: number; uncertain: boolean };

const cellSize = 56;
const glyphSize = 20;

function luminance(image: ImageData) {
  const values = new Uint8Array(image.width * image.height);
  for (let index = 0; index < values.length; index++) {
    const offset = index * 4;
    values[index] = (image.data[offset] * 30 + image.data[offset + 1] * 59 + image.data[offset + 2] * 11) / 100;
  }
  return values;
}

function gridEdges(length: number, span: number, pixel: (line: number, offset: number) => number) {
  const peaks: number[] = [];
  let strongest = -1;
  let strength = 0;
  for (let line = 0; line <= length; line++) {
    let count = 0;
    if (line < length) {
      for (let offset = 0; offset < span; offset++) count += Number(pixel(line, offset) < 112);
    }
    if (count > span * 0.26) {
      if (count > strength) { strongest = line; strength = count; }
    } else if (strongest >= 0) {
      peaks.push(strongest);
      strongest = -1;
      strength = 0;
    }
  }

  const distances = new Float32Array(length);
  let nearest = 0;
  for (let line = 0; line < length; line++) {
    while (nearest + 1 < peaks.length && line > (peaks[nearest] + peaks[nearest + 1]) / 2) nearest++;
    distances[line] = peaks.length ? Math.abs(line - peaks[nearest]) : Infinity;
  }
  let edges: [number, number] | undefined;
  let best = 6.5;
  for (const first of peaks) {
    for (const last of peaks) {
      const step = (last - first) / 9;
      if (step < length / 36) continue;
      let score = 0;
      for (let index = 0; index <= 9; index++) {
        const expected = first + index * step;
        if (distances[Math.round(expected)] < Math.max(2, step * 0.08)) score++;
      }
      score += (last - first) / length * 0.25;
      if (score > best) { best = score; edges = [first, last]; }
    }
  }
  return edges;
}

export function detectCorners(image: ImageData): Point[] | undefined {
  const gray = luminance(image);
  const { width, height } = image;
  const x = gridEdges(width, height, (line, offset) => gray[offset * width + line]);
  const y = gridEdges(height, width, (line, offset) => gray[line * width + offset]);
  if (!x || !y) return;
  const [left, right] = x;
  const [top, bottom] = y;
  const ratio = (right - left) / (bottom - top);
  if (ratio < 0.8 || ratio > 1.25) return;
  return [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
}

export function validCorners(points: Point[]) {
  return points.length === 4 && points.every((a, index) => {
    const b = points[(index + 1) % 4];
    const c = points[(index + 2) % 4];
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > 200;
  });
}

// Map the unit square into the selected quadrilateral with a projective transform.
function rectify(image: ImageData, [a, b, c, d]: Point[]) {
  const dx = b.x - c.x;
  const dy = b.y - c.y;
  const ex = d.x - c.x;
  const ey = d.y - c.y;
  const sx = a.x - b.x + c.x - d.x;
  const sy = a.y - b.y + c.y - d.y;
  const determinant = dx * ey - ex * dy;
  const g = (sx * ey - ex * sy) / determinant;
  const h = (dx * sy - sx * dy) / determinant;

  const gray = luminance(image);
  const size = cellSize * 9;
  return Uint8Array.from({ length: size * size }, (_, index) => {
    const u = (index % size + 0.5) / size;
    const v = (Math.floor(index / size) + 0.5) / size;
    const scale = 1 + g * u + h * v;
    const x = (a.x + (b.x * (1 + g) - a.x) * u + (d.x * (1 + h) - a.x) * v) / scale;
    const y = (a.y + (b.y * (1 + g) - a.y) * u + (d.y * (1 + h) - a.y) * v) / scale;
    return gray[Math.floor(y) * image.width + Math.floor(x)] ?? 255;
  });
}

function extractGlyph(values: Uint8Array, size: number) {
  const sorted = values.slice().sort();
  const background = sorted[Math.floor(sorted.length * 0.8)];
  const dark = sorted[Math.floor(sorted.length * 0.04)];
  if (background - dark < 30) return;

  const threshold = background - (background - dark) * 0.48;
  const mask = values.map((value) => Number(value < threshold));
  let largest: number[] = [];
  for (let index = 0; index < mask.length; index++) {
    if (!mask[index]) continue;
    const component = [index];
    mask[index] = 0;
    for (const current of component) {
      const x = current % size;
      const neighbors = [x > 0 ? current - 1 : -1, x < size - 1 ? current + 1 : -1, current - size, current + size];
      for (const neighbor of neighbors) {
        if (!mask[neighbor]) continue;
        mask[neighbor] = 0;
        component.push(neighbor);
      }
    }
    if (component.length > largest.length) largest = component;
  }
  if (largest.length < size * size * 0.025) return;
  const x = largest.map((index) => index % size);
  const y = largest.map((index) => Math.floor(index / size));
  const left = Math.min(...x);
  const top = Math.min(...y);
  const width = Math.max(...x) - left + 1;
  const height = Math.max(...y) - top + 1;
  if (height < size * 0.25 || width / height > 1.25) return;
  for (const index of largest) mask[index] = 1;
  const pixels = Float32Array.from({ length: glyphSize * glyphSize }, (_, index) => {
    let filled = 0;
    for (const dy of [0.25, 0.75]) {
      for (const dx of [0.25, 0.75]) {
        const px = left + Math.floor((index % glyphSize + dx) * width / glyphSize);
        const py = top + Math.floor((Math.floor(index / glyphSize) + dy) * height / glyphSize);
        filled += mask[py * size + px];
      }
    }
    return filled / 4;
  });
  return { pixels, aspect: width / height };
}

function templates() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = cellSize;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.textAlign = "center";
  context.textBaseline = "middle";
  return ["Arial", "Verdana", "Georgia", "Times New Roman", "Courier New", "system-ui"].flatMap((font) =>
    [400, 700].flatMap((weight) => Array.from({ length: 9 }, (_, index) => {
      context.fillStyle = "white";
      context.fillRect(0, 0, cellSize, cellSize);
      context.fillStyle = "black";
      context.font = `${weight} 36px ${font}`;
      const value = index + 1;
      context.fillText(String(value), cellSize / 2, cellSize / 2);
      const glyph = extractGlyph(luminance(context.getImageData(0, 0, cellSize, cellSize)), cellSize);
      return glyph ? { ...glyph, value } : undefined;
    }).filter((glyph) => glyph !== undefined)));
}

export function readGrid(image: ImageData, corners: Point[]): Reading[] {
  const board = rectify(image, corners);
  const references = templates();
  const inset = 8;
  const width = cellSize - inset * 2;
  return Array.from({ length: 81 }, (_, index) => {
    const left = (index % 9) * cellSize + inset;
    const top = Math.floor(index / 9) * cellSize + inset;
    const values = Uint8Array.from({ length: width * width }, (_, offset) =>
      board[(top + Math.floor(offset / width)) * cellSize * 9 + left + offset % width]);
    const glyph = extractGlyph(values, width);
    if (!glyph) return { value: 0, uncertain: Math.min(...values) < 130 && values.filter((value) => value < 130).length > width };
    const scores = Array<number>(10).fill(Infinity);
    for (const reference of references) {
      let difference = 0;
      for (let pixel = 0; pixel < glyph.pixels.length; pixel++) {
        difference += (glyph.pixels[pixel] - reference.pixels[pixel]) ** 2;
      }
      const score = difference / glyph.pixels.length + Math.abs(glyph.aspect - reference.aspect) * 0.09;
      scores[reference.value] = Math.min(score, scores[reference.value]);
    }
    const [first, second] = scores.map((score, value) => ({ score, value })).slice(1).sort((a, b) => a.score - b.score);
    return { value: first.score < 0.34 ? first.value : 0, uncertain: first.score > 0.14 || second.score - first.score < 0.04 };
  });
}
