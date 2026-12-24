// Zeichnet das Logo und alles, was daraus entsteht: Browser-Symbol, App-Symbole, Schriftzug, Kopf fürs README, Bild zum Teilen.
// node scripts/logo.mjs   Braucht Chrome und ImageMagick (magick). Die verworfenen Ideen liegen in design/logo/ideas.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const WHITE = '#F5F8FF';
const BLUE = '#1F66FF';
const CYAN = '#2FE6FF';
const PINK = '#FF2A9D';
const TOWER = '#130A2E';
const LAMP = '#FFC46B';
const SKY = [[0, '#12082E'], [0.52, '#5E1590'], [0.86, '#F02C96'], [1, '#FF6F86']];

const round = (v) => +v.toFixed(1);
const path = (points) => `M${points.map((p) => `${round(p[0])} ${round(p[1])}`).join('L')}Z`;
const shape = (points, fill) => `<path d="${path(points)}" fill="${fill}"/>`;
let ids = 0;
const blur = (inner, radius, opacity) => {
  const id = `b${ids++}`;
  return `<filter id="${id}" x="-40%" y="-40%" width="180%" height="180%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${radius}"/></filter><g filter="url(#${id})" opacity="${opacity}">${inner}</g>`;
};
const sky = (width, height) => {
  const id = `s${ids++}`;
  return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${SKY.map(([at, c]) => `<stop offset="${at}" stop-color="${c}"/>`).join('')}</linearGradient><rect width="${width}" height="${height}" fill="url(#${id})"/>`;
};

/**
 * Der Looping: ein Band im Raum, schräg von vorn gesehen. Es zerfällt in drei zusammenhängende Flächen:
 * Einfahrt (Innenseite), Außenseite rechts, Innenseite links mit der Ausfahrt.
 * size ist die Höhe des Rings, cx und cy seine Mitte. Jede Fläche liegt auf einer etwas größeren in Cyan:
 * So läuft die Leuchtkante auch dort durch, wo sich das Band wegdreht.
 */
function loop({ size, cx, cy, wide = 132, edge = 10, rim = size / 90, blue = BLUE }) {
  const RADIUS = 150;
  const STRETCH = 1.16;
  const REACH = 2600;
  const SHIFT = 215;
  const YAW = 0.56;
  const PITCH = 0.24;
  const LEAN = Math.tan((7 * Math.PI) / 180);
  const STEPS = 120;
  const spot = (a) => [RADIUS * Math.sin(a), RADIUS * STRETCH * (1 - Math.cos(a)), (SHIFT * (a - Math.sin(a) * 0.4)) / (Math.PI * 2)];
  const see = ([x, y, z], across) => {
    const side = x * Math.cos(YAW) + (z + across) * Math.sin(YAW);
    const deep = -x * Math.sin(YAW) + (z + across) * Math.cos(YAW);
    const up = y * Math.cos(PITCH) + deep * Math.sin(PITCH);
    return [side + up * LEAN, up, deep * Math.cos(PITCH) + y * Math.sin(PITCH)];
  };
  /** Zeigt das Band hier seine Innenseite? */
  const inner = (p, q) => {
    const [a, b, c] = [see(p, 0), see(q, 0), see(q, wide)];
    return (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) > 0;
  };
  const innerAt = (a) => inner(spot(a - 1e-4), spot(a + 1e-4));
  const angles = Array.from({ length: STEPS + 1 }, (_, i) => (i / STEPS) * Math.PI * 2);
  // Wo sich das Band wegdreht, braucht es einen Punkt genau an der Wende, sonst treffen sich die Kanten nicht
  for (let i = STEPS - 1; i > 0; i--) {
    let [from, to] = [angles[i], angles[i + 1]];
    if (innerAt(from) === innerAt(to)) continue;
    const side = innerAt(from);
    for (let k = 0; k < 24; k++) {
      const middle = (from + to) / 2;
      if (innerAt(middle) === side) from = middle;
      else to = middle;
    }
    angles.splice(i + 1, 0, from);
  }
  const ring = angles.map(spot);
  const line = [[-REACH, 0, 0], ...ring, [REACH, 0, SHIFT]];
  const seen = ring.flatMap((p) => [see(p, 0), see(p, wide)]);
  const range = (axis) => [Math.min(...seen.map((p) => p[axis])), Math.max(...seen.map((p) => p[axis]))];
  const [left, right] = range(0);
  const [low, high] = range(1);
  const k = size / (high - low);
  const put = (p, across) => {
    const [x, y] = see(p, across);
    return [cx + (x - (left + right) / 2) * k, cy - (y - (low + high) / 2) * k];
  };
  const faces = [];
  for (let i = 0; i < line.length - 1; i++) {
    const inside = inner(line[i], line[i + 1]);
    if (faces.at(-1)?.inside === inside) faces.at(-1).to = i + 1;
    else faces.push({ inside, from: i, to: i + 1 });
  }
  const depth = (f) => {
    const own = line.slice(f.from, f.to + 1).filter((p) => ring.includes(p));
    return own.reduce((sum, p) => sum + see(p, wide / 2)[2], 0) / own.length;
  };
  const band = (f, a, b) => {
    const part = line.slice(f.from, f.to + 1);
    return [...part.map((p) => put(p, a)), ...part.map((p) => put(p, b)).reverse()];
  };
  return faces
    .sort((a, b) => depth(b) - depth(a))
    .map((f) => `<path d="${path(band(f, 0, wide))}" fill="${CYAN}" stroke="${CYAN}" stroke-width="${round(rim * 2)}" stroke-linejoin="bevel"/>` + shape(band(f, edge, wide - edge), f.inside ? WHITE : blue))
    .join('');
}
const glowing = (o, radius) => blur(loop(o), radius, 0.65) + loop(o);

/** Hochhäuser: linke Kante, Breite, Höhe, gekappte Ecke (rechts, links wenn negativ). Dazu ein paar erleuchtete Fenster. */
const towers = (ground, list, lamps) => list.map(([x, w, h, cut]) => {
  const top = ground - h;
  const left = Math.max(0, -cut);
  const right = Math.max(0, cut);
  return shape([[x, ground], [x, top + left], [x + left, top], [x + w - right, top], [x + w, top + right], [x + w, ground]], TOWER);
}).join('') + lamps.map(([x, y]) => `<rect x="${x}" y="${y}" width="15" height="11" fill="${LAMP}"/>`).join('');

/** Buchstaben auf 100 Einheiten Höhe: Breite, Umriss, Löcher. */
const hole = (y) => [[27, y], [52, y], [57, y + 5], [57, y + 13], [52, y + 18], [27, y + 18]];
const LETTERS = {
  V: [86, [[0, 0], [30, 0], [46, 62], [62, 0], [92, 0], [64, 100], [28, 100]]],
  I: [28, [[0, 0], [28, 0], [28, 100], [0, 100]]],
  B: [84, [[0, 0], [68, 0], [84, 16], [84, 40], [75, 50], [84, 60], [84, 84], [68, 100], [0, 100]], hole(22), hole(60)],
  E: [78, [[0, 0], [78, 0], [72, 22], [27, 22], [27, 39], [66, 39], [60, 61], [27, 61], [27, 78], [78, 78], [72, 100], [14, 100], [0, 86]]],
  Z: [84, [[6, 0], [84, 0], [84, 24], [39, 78], [84, 78], [78, 100], [0, 100], [0, 76], [45, 22], [0, 22]]],
  R: [85, [[0, 0], [68, 0], [84, 16], [84, 46], [71, 60], [85, 100], [55, 100], [42, 62], [27, 62], [27, 100], [0, 100]], hole(22)],
  O: [88, [[18, 0], [70, 0], [88, 18], [88, 82], [70, 100], [18, 100], [0, 82], [0, 18]], [[34, 22], [54, 22], [61, 29], [61, 71], [54, 78], [34, 78], [27, 71], [27, 29]]],
};
/** Streifen der Bildstörung von oben nach unten: Höhe, Versatz. */
const TEAR = [[26, 0], [12, 8], [26, 0], [9, -7], [27, 0]];
const GHOST = 5;
const SLANT = Math.tan((12 * Math.PI) / 180);
/** Je Buchstabe die Umrisse, dazu die Breite des ganzen Worts. */
function letters(gap = 13, space = 30) {
  const out = [];
  let x = 0;
  for (const ch of 'VIBE ZERO') {
    if (ch === ' ') { x += space; continue; }
    const [width, ...rings] = LETTERS[ch];
    out.push(rings.map((r) => r.map(([a, b]) => [a + x, b])));
    x += width + gap;
  }
  return { out, width: x - gap };
}
const WORD = letters();
/** Schneidet einen Umriss auf die Höhen von y0 bis y1 zu. Die Umrisse sind Vielecke, deshalb genügt das Kappen an zwei Geraden. */
function slice(ring, y0, y1) {
  const cut = (points, keep, y) => points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length];
    const cross = [p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]), y];
    return keep(p) ? (keep(q) ? [p] : [p, cross]) : keep(q) ? [cross] : [];
  });
  return cut(cut(ring, (p) => p[1] >= y0, y0), (p) => p[1] <= y1, y1);
}
const slanted = (points, dx = 0) => points.map(([x, y]) => [x + dx + (100 - y) * SLANT, y]);
const outline = (dx = 0, y0 = 0, y1 = 100) => WORD.out.map((rings) => rings.map((r) => slice(r, y0, y1)).filter((r) => r.length > 2).map((r) => path(slanted(r, dx))).join('')).join('');
/** Der Schriftzug: weiß, zwei Streifen verrutscht, dahinter Cyan und Pink. */
function word(torn = true, ink = WHITE) {
  if (!torn) return `<path fill="${ink}" fill-rule="evenodd" d="${outline()}"/>`;
  let y = 0;
  let still = '';
  let behind = '';
  for (const [height, dx] of TEAR) {
    still += outline(dx, y, y + height);
    if (dx) behind += [[-GHOST, CYAN], [GHOST, PINK]].map(([g, c]) => `<path fill="${c}" fill-rule="evenodd" d="${outline(dx + g, y, y + height)}"/>`).join('');
    y += height;
  }
  return `${behind}<path fill="${ink}" fill-rule="evenodd" d="${still}"/>`;
}
const halves = () => [[0, 4, CYAN], [4, 8, PINK]].map(([a, b, c]) => `<path fill="${c}" fill-rule="evenodd" d="${WORD.out.slice(a, b).flat().map((r) => path(slanted(r))).join('')}"/>`).join('');
/** Rahmen des Schriftzugs, ringsum vier Einheiten Luft. */
const WORD_BOX = (() => {
  let top = 0;
  const xs = TEAR.flatMap(([height, dx]) => {
    const points = WORD.out.flat().flatMap((r) => slanted(slice(r, top, top + height), dx)).map((p) => p[0]);
    top += height;
    const spill = dx ? GHOST : 0;
    return [Math.min(...points) - spill, Math.max(...points) + spill];
  });
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  return { x: round(left - 4), y: -4, width: round(right - left + 8), height: 108 };
})();
const placed = (x, y, width) => `<g transform="translate(${x} ${y}) scale(${(width / (WORD.width + 100 * SLANT)).toFixed(4)})">${blur(halves(), 10, 0.55)}${word()}</g>`;

const svg = (width, height, inner, radius = 0) => {
  ids = 0;
  const body = inner();
  const id = 'corner';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${radius ? `<clipPath id="${id}"><rect width="${width}" height="${height}" rx="${radius}"/></clipPath><g clip-path="url(#${id})">${body}</g>` : body}</svg>\n`;
};
const BLOCKS = [[-16, 104, 236, 26], [96, 62, 148, 0], [352, 70, 190, 0], [430, 104, 292, -26]];
const LIT = [[24, 312], [24, 344], [52, 328], [376, 424], [376, 456], [456, 290], [456, 342], [484, 316]];
const icon = (radius) => svg(512, 512, () => sky(512, 512) + towers(512, BLOCKS, LIT) + glowing({ size: 388, cx: 256, cy: 242 }, 15), radius);
/** Für Android: Alles Wichtige bleibt im Kreis, auf den das Telefon zuschneiden darf. */
const masked = () => svg(512, 512, () => sky(512, 512) + towers(512, BLOCKS.map(([x, w, h, c], i) => [x, w, h * (i === 2 ? 1 : 0.86), c]), [[30, 330], [58, 346], [128, 446], [376, 408], [376, 440], [456, 322], [484, 340]]) + glowing({ size: 344, cx: 256, cy: 250 }, 13));
/** Bis 48 Pixel: breiteres Band, helleres Blau, keine Häuser. */
const small = (radius) => svg(512, 512, () => sky(512, 512) + loop({ size: 424, cx: 256, cy: 244, wide: 176, edge: 0, rim: 9, blue: '#4A92FF' }), radius);
/** Mit Breite und Höhe, sonst zeichnet Firefox vor 120 ihn nicht auf eine Leinwand. */
const wordmark = (torn, ink) => `<svg xmlns="http://www.w3.org/2000/svg" width="${WORD_BOX.width}" height="${WORD_BOX.height}" viewBox="${WORD_BOX.x} ${WORD_BOX.y} ${WORD_BOX.width} ${WORD_BOX.height}">${word(torn, ink)}</svg>\n`;
const WIDE = [[-20, 120, 270, 24], [118, 70, 190, 0], [560, 84, 226, 0], [664, 110, 96, 0], [820, 74, 256, 0], [980, 132, 176, 24], [1160, 80, 226, 0], [1262, 110, 150, 0], [1420, 90, 232, -24], [1520, 120, 196, 0]];
const WIDE_LIT = [[34, 304], [66, 304], [592, 430], [592, 462], [846, 326], [846, 354], [1012, 412], [1186, 356], [1186, 388], [1448, 366], [1476, 384], [1560, 388]];
const banner = () => svg(1600, 560, () => sky(1600, 560) + towers(560, WIDE, WIDE_LIT) + glowing({ size: 356, cx: 350, cy: 226 }, 14) + placed(640, 140, 800));
const share = () => svg(1200, 630, () => sky(1200, 630) + towers(630, [[-16, 110, 300, 26], [102, 66, 190, 0], [470, 80, 220, 0], [566, 104, 122, 0], [720, 72, 262, 0], [880, 124, 176, 24], [1040, 72, 300, 0], [1124, 100, 214, 0]], [[28, 370], [28, 410], [62, 390], [500, 428], [500, 560], [748, 396], [748, 440], [912, 480], [1062, 366], [1062, 420], [1156, 446]])
  + glowing({ size: 470, cx: 290, cy: 292 }, 17) + placed(500, 190, 610));

for (const dir of ['design/logo', 'public', '.shots/bilder']) mkdirSync(dir, { recursive: true });
const files = { 'design/logo/icon.svg': icon(112), 'design/logo/icon-small.svg': small(112), 'design/logo/wordmark.svg': wordmark(true), 'design/logo/wordmark-plain.svg': wordmark(false), 'design/logo/wordmark-dark.svg': wordmark(true, SKY[0][1]), 'public/icon.svg': small(112), 'public/wordmark.svg': wordmark(true), 'public/wordmark-plain.svg': wordmark(false) };
for (const [name, text] of Object.entries(files)) writeFileSync(name, text);

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  const shot = async (text, width, height, to, more = []) => {
    await page.setViewportSize({ width, height });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${width}px;height:${height}px}</style>${text}`);
    const raw = '.shots/bilder/logo.png';
    await page.screenshot({ path: raw, omitBackground: true });
    execFileSync('magick', [raw, '-strip', ...more, to]);
  };
  await shot(small(112), 48, 48, 'public/icon-48.png');
  await shot(icon(0), 180, 180, 'public/icon-180.png');
  await shot(icon(112), 192, 192, 'public/icon-192.png');
  await shot(icon(112), 512, 512, 'public/icon-512.png');
  await shot(masked(), 512, 512, 'public/icon-mask-512.png');
  await shot(share(), 1200, 630, 'public/share.jpg', ['-quality', '88']);
  await shot(banner(), 1600, 560, 'docs/banner.jpg', ['-quality', '90']);
} finally {
  await browser.close();
}
