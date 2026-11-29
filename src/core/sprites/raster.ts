// Tiny DOM-free RGBA raster used to draw every MEMO sprite in code.
export type RGBA = [number, number, number, number];

export function hex(c: string, a = 255): RGBA {
  const n = parseInt(c.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}

export class Grid {
  readonly data: Uint8ClampedArray;
  constructor(readonly w: number, readonly h: number) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }
  inside(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  set(x: number, y: number, c: RGBA) {
    x |= 0; y |= 0;
    if (!this.inside(x, y)) return;
    const i = (y * this.w + x) * 4;
    this.data[i] = c[0]; this.data[i + 1] = c[1]; this.data[i + 2] = c[2]; this.data[i + 3] = c[3];
  }
  get(x: number, y: number): RGBA {
    if (!this.inside(x, y)) return [0, 0, 0, 0];
    const i = (y * this.w + x) * 4;
    return [this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]];
  }
  opaque(x: number, y: number) { return this.inside(x, y) && this.data[(y * this.w + x) * 4 + 3] > 0; }
  rect(x: number, y: number, w: number, h: number, c: RGBA) {
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) this.set(x + xx, y + yy, c);
  }
  hline(x: number, y: number, w: number, c: RGBA) { this.rect(x, y, w, 1, c); }
  vline(x: number, y: number, h: number, c: RGBA) { this.rect(x, y, 1, h, c); }
  /** Draw another grid onto this one at (dx, dy); transparent pixels are skipped. */
  blit(src: Grid, dx: number, dy: number) {
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      const i = (y * src.w + x) * 4;
      if (src.data[i + 3] > 0) this.set(dx + x, dy + y, [src.data[i], src.data[i + 1], src.data[i + 2], src.data[i + 3]]);
    }
  }
  rotateCCW(): Grid { // 90 degrees counter-clockwise ("-90")
    const out = new Grid(this.h, this.w);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) out.set(y, this.w - 1 - x, this.get(x, y));
    return out;
  }
  flipX(): Grid {
    const out = new Grid(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) out.set(this.w - 1 - x, y, this.get(x, y));
    return out;
  }
  /** Add a 1px dark outline around every opaque shape (retro pixel look). */
  outline(c: RGBA): Grid {
    const out = new Grid(this.w, this.h);
    out.data.set(this.data);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.opaque(x, y)) continue;
      if (this.opaque(x + 1, y) || this.opaque(x - 1, y) || this.opaque(x, y + 1) || this.opaque(x, y - 1)) out.set(x, y, c);
    }
    return out;
  }
  opaqueCount() { let n = 0; for (let i = 3; i < this.data.length; i += 4) if (this.data[i] > 0) n++; return n; }
  equals(o: Grid) { return o.w === this.w && o.h === this.h && this.data.every((v, i) => v === o.data[i]); }
}
