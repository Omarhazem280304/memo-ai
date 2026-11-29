import { PNG } from 'pngjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { STATES, STATE_NAMES, FRAME_W, FRAME_H, renderState } from '../src/core/sprites/scene.js';
import { Grid } from '../src/core/sprites/raster.js';

const SCALE = 3, PAD = 2, BG: [number, number, number] = [58, 66, 92];
const cols = 4; // frames per state per row
const rows = STATE_NAMES.length;
const cw = FRAME_W * SCALE + PAD, ch = FRAME_H * SCALE + PAD;
const png = new PNG({ width: cols * cw, height: rows * ch });
for (let i = 0; i < png.data.length; i += 4) { png.data[i] = BG[0]; png.data[i + 1] = BG[1]; png.data[i + 2] = BG[2]; png.data[i + 3] = 255; }
const put = (g: Grid, ox: number, oy: number) => {
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const a = g.data[(y * g.w + x) * 4 + 3]; if (!a) continue;
    for (let sy = 0; sy < SCALE; sy++) for (let sx = 0; sx < SCALE; sx++) {
      const o = ((oy + y * SCALE + sy) * png.width + ox + x * SCALE + sx) * 4;
      for (let k = 0; k < 3; k++) png.data[o + k] = g.data[(y * g.w + x) * 4 + k]; png.data[o + 3] = 255;
    }
  }
};
STATE_NAMES.forEach((n, r) => { for (let c = 0; c < cols; c++) put(renderState(n, c), c * cw, r * ch); });
mkdirSync('assets', { recursive: true });
writeFileSync('assets/sprite-sheet-preview.png', PNG.sync.write(png));
console.log('wrote assets/sprite-sheet-preview.png', png.width, png.height, Object.keys(STATES).length, 'states');
