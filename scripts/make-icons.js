/**
 * Generates every app icon from one vector description, so they can never drift apart.
 *
 *   node scripts/make-icons.js
 *
 * Summit uses the same rounded strokes and sun as the selected 100-unit wireframe.
 * A full-bleed adaptive background lets Pixel apply its own circular mask.
 */
const path = require('path');
const Jimp = require('jimp-compact');

const ASSETS = path.join(__dirname, '..', 'assets');
const BACKGROUND = '#90E9B8';
const CANVAS = 100;
const CENTRE = CANVAS / 2;
const SS = 4;
// Pixel shows the middle 72 of 108 dp. The mark fits inside the 66 dp safe circle.
const SCALES = { fullBleed: 1, adaptive: 72 / 108, splash: 0.85, notification: 1.18 };

function hexToRgb(colour) {
  const n = parseInt(colour.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length2 = dx * dx + dy * dy;
  let t = length2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / length2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** A line segment with round caps, scaled about the centre of the canvas. */
function bar(x1, y1, x2, y2, width, scale) {
  const s = (v) => CENTRE + (v - CENTRE) * scale;
  const w = width * scale;
  return (x, y) => distanceToSegment(x, y, s(x1), s(y1), s(x2), s(y2)) <= w / 2;
}

function markLayers(scale, { monochrome = false, splash = false } = {}) {
  return [
    { colour: monochrome ? '#FFFFFF' : '#FCFFF4', opacity: 1, parts: [bar(36, 32, 36, 32, 18, scale)] },
    {
      colour: monochrome ? '#FFFFFF' : splash ? BACKGROUND : '#103C3F',
      opacity: 1,
      parts: [
        bar(19, 66, 35, 51, 10, scale),
        bar(35, 51, 44, 58, 10, scale),
        bar(44, 58, 61, 31, 10, scale),
        bar(61, 31, 79, 66, 10, scale),
      ],
    },
  ];
}

/** Rasterises layers onto a square canvas. `background` may be null for transparency. */
function render(size, background, layers) {
  const image = new Jimp(size, size, 0x00000000);
  const backgroundRgb = background ? hexToRgb(background) : null;
  const scaleToCanvas = size / CANVAS;

  const parts = [];
  for (const layer of layers) {
    const rgb = hexToRgb(layer.colour);
    for (const hit of layer.parts) parts.push({ rgb, alpha: layer.opacity, hit });
  }

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let [r, g, b] = backgroundRgb ?? [0, 0, 0];
      let a = backgroundRgb ? 1 : 0;

      for (const { rgb, alpha, hit } of parts) {
        let covered = 0;
        for (let sy = 0; sy < SS; sy++) {
          for (let sx = 0; sx < SS; sx++) {
            const x = (px + (sx + 0.5) / SS) / scaleToCanvas;
            const y = (py + (sy + 0.5) / SS) / scaleToCanvas;
            if (hit(x, y)) covered++;
          }
        }
        if (covered === 0) continue;

        const cov = (covered / (SS * SS)) * alpha;
        const outA = cov + a * (1 - cov);
        r = (rgb[0] * cov + r * a * (1 - cov)) / outA;
        g = (rgb[1] * cov + g * a * (1 - cov)) / outA;
        b = (rgb[2] * cov + b * a * (1 - cov)) / outA;
        a = outA;
      }

      const packed =
        (((Math.round(r) & 255) << 24) | ((Math.round(g) & 255) << 16) | ((Math.round(b) & 255) << 8) | (Math.round(a * 255) & 255)) >>> 0;
      image.bitmap.data.writeUInt32BE(packed, (py * size + px) * 4);
    }
  }
  return image;
}

const OUTPUTS = [
  // Square icon with the background baked in, for launchers that don't use adaptive icons.
  { file: 'icon.png', size: 1024, background: BACKGROUND, layers: () => markLayers(SCALES.fullBleed) },
  // Adaptive icon: Android composites these two and masks the result.
  { file: 'android-icon-foreground.png', size: 1024, background: null, layers: () => markLayers(SCALES.adaptive) },
  { file: 'android-icon-background.png', size: 1024, background: BACKGROUND, layers: () => [] },
  // Themed icons: Android recolours this to match the wallpaper, so shape is all that matters.
  { file: 'android-icon-monochrome.png', size: 1024, background: null, layers: () => markLayers(SCALES.adaptive, { monochrome: true }) },
  // Splash: shown with resizeMode "contain" over the app's background colour.
  { file: 'splash-icon.png', size: 1024, background: null, layers: () => markLayers(SCALES.splash, { splash: true }) },
  { file: 'favicon.png', size: 48, background: BACKGROUND, layers: () => markLayers(SCALES.fullBleed) },
  // Android notification small icon: white silhouette, transparent, tinted by the app's accent.
  { file: 'notification-icon.png', size: 256, background: null, layers: () => markLayers(SCALES.notification, { monochrome: true }) },
];

async function main() {
  for (const { file, size, background, layers } of OUTPUTS) {
    const image = render(size, background, layers());
    await image.writeAsync(path.join(ASSETS, file));
    console.log(`wrote assets/${file} (${size}px)`);
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

// Exported so a preview script can re-render the mark at other scales without duplicating it.
module.exports = { render, markLayers, SCALES, BACKGROUND, CANVAS };
