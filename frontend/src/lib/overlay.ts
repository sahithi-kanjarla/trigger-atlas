// Turn a weather grid (one value per 0.25 or 0.5 degree cell) into a smooth image
// the map can lay over India.
//
// Why smooth? Drawing each cell as a square shows "boxes". Instead, every pixel's value
// is blended from the 4 nearest cell centres (bilinear interpolation), so colours flow
// gently from cell to cell. Cells with no data (sea, outside India) fade out, which
// also gives a soft coastline.
//
// Why the Mercator maths? Web maps stretch the north more than the south (Web Mercator).
// If we drew rows of equal latitude, the image would be slightly misplaced up north.
// So each pixel row is converted back to its true latitude before sampling.

import type { Grid } from "../api";
import { colorAt, type Scale } from "./scales";

const WIDTH = 900; // pixels across India; more = sharper but slower

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latFromMercY = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;

export interface Overlay {
  url: string; // PNG as a data: URL
  // Corners for MapLibre's image source: top-left, top-right, bottom-right, bottom-left.
  coordinates: [[number, number], [number, number], [number, number], [number, number]];
}

export function renderOverlay(grid: Grid, scale: Scale): Overlay {
  const { values, lat0, lon0, step } = grid;
  const nLat = values.length;
  const nLon = values[0].length;
  // Image edges = outer edges of the outer cells.
  const west = lon0 - step / 2;
  const east = lon0 + (nLon - 1) * step + step / 2;
  const south = lat0 - step / 2;
  const north = lat0 + (nLat - 1) * step + step / 2;

  const yTop = mercY(north);
  const yBottom = mercY(south);
  const widthRadians = ((east - west) * Math.PI) / 180;
  const height = Math.round((WIDTH * (yTop - yBottom)) / widthRadians);

  // Pre-compute 256 colours across the scale, so the pixel loop only does a lookup.
  const lo = scale.stops[0].value;
  const hi = scale.stops[scale.stops.length - 1].value;
  const lut = Array.from({ length: 256 }, (_, k) => colorAt(scale, lo + ((hi - lo) * k) / 255));

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(WIDTH, height);
  const px = image.data;

  const cell = (i: number, j: number) =>
    i < 0 || j < 0 || i >= nLat || j >= nLon ? null : values[i][j];

  for (let y = 0; y < height; y++) {
    const lat = latFromMercY(yTop - ((y + 0.5) / height) * (yTop - yBottom));
    const fi = (lat - lat0) / step; // fractional row in the grid
    const i0 = Math.floor(fi);
    const ti = fi - i0;
    for (let x = 0; x < WIDTH; x++) {
      const lon = west + ((x + 0.5) / WIDTH) * (east - west);
      const fj = (lon - lon0) / step;
      const j0 = Math.floor(fj);
      const tj = fj - j0;

      // Bilinear: weight each of the 4 corners by how close the pixel is to it,
      // skipping corners with no data.
      let sum = 0;
      let weight = 0;
      const corners: [number, number, number][] = [
        [i0, j0, (1 - ti) * (1 - tj)],
        [i0, j0 + 1, (1 - ti) * tj],
        [i0 + 1, j0, ti * (1 - tj)],
        [i0 + 1, j0 + 1, ti * tj],
      ];
      for (const [i, j, w] of corners) {
        const v = cell(i, j);
        if (v !== null && w > 0) {
          sum += v * w;
          weight += w;
        }
      }
      if (weight < 0.25) continue; // mostly no-data around here: leave transparent

      const value = sum / weight;
      const k = Math.max(0, Math.min(255, Math.round(((value - lo) / (hi - lo)) * 255)));
      const [r, g, b, a] = lut[k];
      // Fade out towards no-data cells: full colour once 75% of the weight has data.
      const edge = Math.min(1, (weight - 0.25) / 0.5);
      const p = (y * WIDTH + x) * 4;
      px[p] = r;
      px[p + 1] = g;
      px[p + 2] = b;
      px[p + 3] = a * edge;
    }
  }
  ctx.putImageData(image, 0, 0);

  // A light blur (about half a 0.25 degree cell) hides the leftover cell-grid texture.
  // Browsers without canvas filters (older Safari) just skip it.
  const smooth = document.createElement("canvas");
  smooth.width = WIDTH;
  smooth.height = height;
  const sctx = smooth.getContext("2d")!;
  sctx.filter = `blur(${Math.max(2, Math.round((WIDTH / (east - west)) * step * 0.4))}px)`;
  sctx.drawImage(canvas, 0, 0);
  return {
    url: smooth.toDataURL("image/png"),
    coordinates: [[west, north], [east, north], [east, south], [west, south]],
  };
}

/** Value of the grid cell containing (lat, lon), or null. Used for the hover readout. */
export function valueAt(grid: Grid, lat: number, lon: number): number | null {
  const i = Math.round((lat - grid.lat0) / grid.step);
  const j = Math.round((lon - grid.lon0) / grid.step);
  return grid.values[i]?.[j] ?? null;
}
