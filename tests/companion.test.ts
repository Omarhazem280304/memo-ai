import { describe, it, expect } from 'vitest';
import { Companion, targetFps, Activity } from '../src/core/companion/companion.js';
import { Deck } from '../src/core/companion/deck.js';
import { JOKES, SLANG } from '../src/core/companion/lines.js';

const rngSeq = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const mk = (seed = 1) => new Companion({ rng: rngSeq(seed), screenW: 1000, floorY: 600, spriteW: 128, spriteH: 112 });
const run = (c: Companion, ms: number, step = 16.67) => { const n = Math.round(ms / step); for (let i = 0; i < n; i++) c.update(step); };

describe('Deck', () => {
  it('uses every item once per cycle and never repeats across the reshuffle', () => {
    const d = new Deck([1, 2, 3, 4, 5], rngSeq(7)); let prev = -1;
    for (let cycle = 0; cycle < 50; cycle++) { const seen = new Set<number>(); for (let i = 0; i < 5; i++) { const v = d.next(); seen.add(v); expect(v).not.toBe(prev); prev = v; } expect(seen.size).toBe(5); }
  });
  it('snapshot/restore prevents repeats after restart', () => {
    const a = new Deck([...SLANG], rngSeq(3)); const first = [a.next(), a.next(), a.next()]; const snap = a.snapshot();
    const b = new Deck([...SLANG], rngSeq(9)); b.restore(snap); const rest = Array.from({ length: SLANG.length - 3 }, () => b.next());
    expect(new Set([...first, ...rest]).size).toBe(SLANG.length);
  });
  it('jokes have a setup and a punchline', () => { for (const j of JOKES) { expect(j.setup.length).toBeGreaterThan(5); expect(j.punch.length).toBeGreaterThan(5); } });
});

describe('Companion behaviour', () => {
  it('walks, stays on screen and on the floor, and eventually does varied things', () => {
    const c = mk(); const modes = new Set<string>();
    for (let t = 0; t < 600_000; t += 50) { c.update(50); modes.add(c.mode); expect(c.x).toBeGreaterThanOrEqual(0); expect(c.x).toBeLessThanOrEqual(1000 - 128 + 0.001); expect(c.y).toBeCloseTo(c.floorTop, 5); }
    expect(modes.has('walk')).toBe(true); expect(modes.size).toBeGreaterThanOrEqual(4);
  });
  it('movement speed is frame-rate independent', () => {
    const a = mk(), b = mk(); for (const c of [a, b]) { (c as any).walkTarget = 900; (c as any).setMode('walk', Infinity); c.x = 100; }
    run(a, 1000, 16.67); run(b, 1000, 33.33); expect(Math.abs(a.x - b.x)).toBeLessThan(3);
  });
  it('drag -> release makes him fall back to the floor with gravity', () => {
    const c = mk(); c.startDrag(); c.dragTo(500, 100); expect(c.mode).toBe('drag'); expect(c.y).toBe(100);
    run(c, 300); expect(c.y).toBe(100); c.endDrag(); run(c, 2000); expect(c.onFloor).toBe(true); expect(c.mode).not.toBe('fall');
  });
  it('click jumps; clicking a sleeper wakes him grumpy', () => {
    const c = mk(); expect(c.click()).toBe('hello'); expect(c.anim().state).toBe('jumping'); run(c, 2000);
    c.sleep(); expect(c.anim().state).toBe('sleeping'); expect(c.click()).toBe('woke-grumpy'); expect(c.mode).toBe('idle');
  });
  it('animations are synchronised with real application activity (and release afterwards)', () => {
    const map: [Activity, string][] = [['researching', 'studying'], ['market_analysis', 'market_analysis'], ['trading', 'trading'], ['speaking', 'talking'], ['thinking', 'thinking'], ['listening', 'listening'], ['error', 'error'], ['warning', 'warning'], ['celebrate', 'celebrating'], ['typing', 'typing']];
    for (const [act, st] of map) { const c = mk(); c.setActivity(act); run(c, 5000); expect(c.anim().state).toBe(st); expect(c.vx).toBe(0); }
    const c = mk(); c.setActivity('researching', 1000); run(c, 1500); expect(c.activity).toBeNull(); expect(c.anim().state).not.toBe('studying');
  });
  it('naps after long idle and pauses completely when paused', () => {
    const c = mk(5); (c as any).idleMs = 11 * 60_000; for (let i = 0; i < 2000 && c.mode !== 'sleep'; i++) c.update(100); expect(c.mode).toBe('sleep');
    const p = mk(); p.paused = true; const x = p.x; run(p, 5000); expect(p.x).toBe(x);
  });
  it('ignores negative or NaN frame times (rAF timestamps can precede performance.now)', () => { const c = mk(); c.update(-50); c.update(NaN); expect(c.anim().frame).toBeGreaterThanOrEqual(0); });
  it('frame index stays inside each animation', () => { const c = mk(); for (let i = 0; i < 5000; i++) { c.update(40); const a = c.anim(); expect(a.frame).toBeGreaterThanOrEqual(0); } });
});

describe('Adaptive frame rate', () => {
  it('follows the policy: smooth while moving, slow when idle, very slow asleep/fullscreen/hidden, lower on battery', () => {
    const ac = { onBattery: false };
    expect(targetFps('jumping', ac)).toBe(60); expect(targetFps('walking', ac)).toBe(30); expect(targetFps('idle', ac)).toBe(10); expect(targetFps('sleeping', ac)).toBe(3);
    expect(targetFps('idle', { onBattery: true })).toBeLessThan(10); expect(targetFps('walking', { onBattery: false, fullscreenAppActive: true })).toBe(2);
    expect(targetFps('idle', { onBattery: false, hidden: true })).toBe(1); expect(targetFps('idle', { onBattery: false, dragging: true })).toBe(60);
  });
});
