/**
 * GeoTIFF → web PNG for hillshade image sources. This IS the standing
 * pipeline now (confirmed Round 3 follow-up): Senthil exports a raw,
 * per-island-clipped elevation DEM from QGIS (no pre-shading applied
 * there), and this script computes the actual hillshade client-side —
 * Horn's method slope/aspect (the same math QGIS's own "Hillshade"
 * raster tool uses) plus a contrast stretch, since these DEMs tend to
 * be coarse relative to their own relief and the physically "correct"
 * shade comes out nearly flat without it (see docs/export-pipeline.md).
 *
 * Usage:
 *   npm run convert-hillshade -- <source.tif> <island-slug>
 *   npm run convert-hillshade                  # defaults to Cradle, back-compat
 *
 * Writes public/geo/<island-slug>_hillshade.png and prints the corner
 * coordinates to paste into the matching `raster` layer's `coordinates`
 * in src/lib/map.ts.
 *
 * Requires: `geotiff` + `pngjs` (devDependencies).
 */
import { fromFile } from "geotiff";
import { PNG } from "pngjs";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const [sourceArg, slugArg] = process.argv.slice(2);
const SOURCE_TIF = sourceArg ? path.resolve(ROOT, sourceArg) : path.join(ROOT, "Hillshade.tif");
const SLUG = slugArg ?? "cradle";
const OUT_PNG = path.join(ROOT, "public", "geo", `${SLUG}_hillshade.png`);
const MAX_WIDTH = 2048;

const NODATA = -9999;
const SUN_AZIMUTH_DEG = 315; // classic NW light, matches QGIS's default
const SUN_ALTITUDE_DEG = 45;
// This DEM is ~11km/pixel — very coarse relative to its own relief, so
// the physically "correct" hillshade comes out nearly flat (observed:
// raw shade values spanning only ~174-184 out of 0-255). Z_FACTOR
// exaggerates slope before shading, and the min/max contrast stretch
// below (not a fixed formula) is what actually makes it read as relief
// — both are stylistic choices for "ink-wash relief," not attempts at
// survey accuracy.
const Z_FACTOR = 12;

function deg2rad(d: number): number {
  return (d * Math.PI) / 180;
}

async function main() {
  const tiff = await fromFile(SOURCE_TIF);
  const image = await tiff.getImage();
  const width = image.getWidth();
  const height = image.getHeight();
  const bbox = image.getBoundingBox() as [number, number, number, number]; // [minX, minY, maxX, maxY]
  const [resX, resYraw] = image.getResolution();
  const resY = Math.abs(resYraw);

  const rasters = await image.readRasters();
  const dem = rasters[0] as Float32Array;

  console.log(`[convert-hillshade] source: ${width}x${height}, bbox=${bbox.map((n) => n.toFixed(4)).join(",")}`);

  // Meters-per-degree, adjusted for latitude at the image's vertical
  // center — good enough for a stylized shade, not survey-grade.
  const midLat = (bbox[1] + bbox[3]) / 2;
  const metersPerDegLat = 111_320;
  const metersPerDegLon = 111_320 * Math.cos(deg2rad(midLat));
  const cellSizeX = resX * metersPerDegLon;
  const cellSizeY = resY * metersPerDegLat;

  const azimuthRad = deg2rad(SUN_AZIMUTH_DEG);
  const altitudeRad = deg2rad(SUN_ALTITUDE_DEG);
  const zenithRad = Math.PI / 2 - altitudeRad;

  const at = (x: number, y: number): number => {
    const xc = Math.min(width - 1, Math.max(0, x));
    const yc = Math.min(height - 1, Math.max(0, y));
    const v = dem[yc * width + xc];
    return v === NODATA ? NaN : v;
  };

  // Pass 1: compute raw shade values and track the real min/max among
  // valid pixels (needed for the contrast stretch below).
  const shade = new Float32Array(width * height);
  const valid = new Uint8Array(width * height);
  let shadeMin = Infinity;
  let shadeMax = -Infinity;
  let nodataCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const center = at(x, y);
      const p = y * width + x;

      if (Number.isNaN(center)) {
        nodataCount++;
        continue;
      }

      // Horn's method (3x3 kernel) for dz/dx, dz/dy.
      const a = at(x - 1, y - 1), b = at(x, y - 1), c = at(x + 1, y - 1);
      const d = at(x - 1, y), f = at(x + 1, y);
      const g = at(x - 1, y + 1), h = at(x, y + 1), i = at(x + 1, y + 1);
      const nz = (v: number) => (Number.isNaN(v) ? center : v);

      const dzdx = (nz(c) + 2 * nz(f) + nz(i) - (nz(a) + 2 * nz(d) + nz(g))) / (8 * cellSizeX);
      const dzdy = (nz(g) + 2 * nz(h) + nz(i) - (nz(a) + 2 * nz(b) + nz(c))) / (8 * cellSizeY);

      const slopeRad = Math.atan(Z_FACTOR * Math.hypot(dzdx, dzdy));
      let aspectRad = Math.atan2(dzdy, -dzdx);
      if (aspectRad < 0) aspectRad += 2 * Math.PI;

      const s =
        Math.cos(zenithRad) * Math.cos(slopeRad) +
        Math.sin(zenithRad) * Math.sin(slopeRad) * Math.cos(azimuthRad - aspectRad);

      shade[p] = s;
      valid[p] = 1;
      if (s < shadeMin) shadeMin = s;
      if (s > shadeMax) shadeMax = s;
    }
  }

  console.log(`[convert-hillshade] raw shade range: ${shadeMin.toFixed(4)} .. ${shadeMax.toFixed(4)} (stretched to 0..255)`);
  const range = shadeMax - shadeMin || 1;

  // Pass 2: contrast-stretch into the PNG.
  const png = new PNG({ width, height });
  for (let p = 0; p < width * height; p++) {
    const idx = p * 4;
    if (!valid[p]) {
      png.data[idx] = 0;
      png.data[idx + 1] = 0;
      png.data[idx + 2] = 0;
      png.data[idx + 3] = 0; // transparent — let the ocean/parchment show through
      continue;
    }
    const gray = Math.round(((shade[p] - shadeMin) / range) * 255);
    png.data[idx] = gray;
    png.data[idx + 1] = gray;
    png.data[idx + 2] = gray;
    png.data[idx + 3] = 255;
  }

  if (width > MAX_WIDTH) {
    console.warn(`[convert-hillshade] ${width}px wide exceeds the ${MAX_WIDTH}px cap — downsampling not implemented here, resize before shipping.`);
  }

  writeFileSync(OUT_PNG, PNG.sync.write(png));

  const corners: [number, number][] = [
    [bbox[0], bbox[3]], // top-left
    [bbox[2], bbox[3]], // top-right
    [bbox[2], bbox[1]], // bottom-right
    [bbox[0], bbox[1]] // bottom-left
  ];

  console.log(`[convert-hillshade] wrote ${path.relative(ROOT, OUT_PNG)} (${width}x${height}, ${nodataCount} nodata px masked transparent)`);
  console.log(`[convert-hillshade] corner coordinates (top-left, top-right, bottom-right, bottom-left):`);
  console.log(JSON.stringify(corners, null, 2));
}

main().catch((err) => {
  console.error("[convert-hillshade] failed:", err);
  process.exitCode = 1;
});
