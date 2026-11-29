import { describe, it, expect } from 'vitest';
import { STATES, STATE_NAMES, FRAME_W, FRAME_H, renderState } from '../src/core/sprites/scene.js';
import { drawPerson, DEFAULT_POSE, BODY_W, BODY_H } from '../src/core/sprites/person.js';
import { Grid, hex } from '../src/core/sprites/raster.js';

describe('Grid', () => {
  it('rotates -90 and flips without losing pixels', () => {
    const g = new Grid(4, 2); g.set(0, 0, hex('#ff0000')); g.set(3, 1, hex('#00ff00'));
    const r = g.rotateCCW(); expect(r.w).toBe(2); expect(r.h).toBe(4);
    expect(r.opaqueCount()).toBe(2); expect(g.flipX().flipX().equals(g)).toBe(true);
  });
  it('outline only adds pixels outside shapes', () => {
    const g = new Grid(5, 5); g.set(2, 2, hex('#ffffff'));
    expect(g.outline(hex('#000000')).opaqueCount()).toBe(5);
  });
});

describe('MEMO character', () => {
  it('has all 19 required states', () => {
    const required = ['idle','walking','running','jumping','waving','listening','thinking','talking','typing','working','studying','drinking_coffee','sleeping','dancing','market_analysis','trading','celebrating','warning','error'];
    expect([...STATE_NAMES].sort()).toEqual([...required].sort());
    for (const n of STATE_NAMES) expect(Object.keys(STATES)).toContain(n);
  });
  it('person body fits the 32x44 spec on the person canvas', () => {
    expect(BODY_W).toBe(32); expect(BODY_H).toBe(44);
    const g = drawPerson(DEFAULT_POSE); expect(g.opaqueCount()).toBeGreaterThan(600);
  });
  it('every frame renders at the shared frame size with transparent background', () => {
    for (const n of STATE_NAMES) for (let i = 0; i < STATES[n].frames.length; i++) {
      const g = renderState(n, i);
      expect([g.w, g.h]).toEqual([FRAME_W, FRAME_H]);
      expect(g.get(0, 0)[3]).toBe(0); // corner stays transparent
      expect(g.opaqueCount()).toBeGreaterThan(500);
    }
  });
  it('animated states actually animate (frames differ)', () => {
    for (const n of STATE_NAMES) {
      const st = STATES[n]; const f0 = renderState(n, 0);
      expect(st.frames.some((_, i) => !renderState(n, i).equals(f0)), n).toBe(true);
    }
  });
  it('talking animates the mouth', () => {
    const a = renderState('talking', 0), b = renderState('talking', 1);
    let diff = 0; for (let y = 24; y < 30; y++) for (let x = 20; x < 36; x++) if (a.get(x, y).join() !== b.get(x, y).join()) diff++;
    expect(diff).toBeGreaterThan(5);
  });
  it('uses the reference palette colours (white tee, black jacket, white sneakers present)', () => {
    const g = renderState('idle', 0); const seen = new Set<string>();
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.opaque(x, y)) seen.add(g.get(x, y).join());
    for (const c of ['#f4f1ea', '#1f1f24', '#f7f7f7', '#1b1411']) expect(seen.has(hex(c).join()), c).toBe(true);
  });
});
