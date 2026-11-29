import { Grid, RGBA } from './raster.js';
import { outfitPalette, Appearance, P } from './palette.js';
import { drawPerson, Pose, DEFAULT_POSE, CharacterStyle } from './person.js';

export const FRAME_W = 64, FRAME_H = 56;
/** Body (32x44) top-left in frame coordinates when dy = 0. */
export const BODY_X = 16, BODY_Y = 11;

type Draw = (g: Grid, t: number) => void;

// ---------- small pixel helpers (frame coordinates) ----------
const px = (g: Grid, x: number, y: number, c: RGBA) => g.set(x, y, c);
const monitor = (g: Grid, x: number, y: number, w: number, h: number, kind: 'candles' | 'code' | 'blank', t: number) => {
  g.rect(x, y, w, h, P.metalDk); g.rect(x + 1, y + 1, w - 2, h - 2, P.screen);
  g.rect(x + w / 2 - 2, y + h, 4, 2, P.metalDk); g.rect(x + w / 2 - 4, y + h + 2, 8, 1, P.metalDk);
  if (kind === 'candles') {
    const bars = [[3, 5, 1], [5, 7, 0], [4, 8, 1], [7, 6, 1], [6, 9, 0], [8, 5, 1], [6, 8, 0], [9, 4, 1]];
    for (let i = 0; i < Math.floor((w - 4) / 2); i++) {
      const [a, b, up] = bars[(i + t) % bars.length]; const col = up ? P.green : P.red;
      const bx = x + 2 + i * 2, top = y + h - 3 - b, hh = Math.max(2, b - a + 2);
      g.rect(bx, top, 1, hh, col); px(g, bx, top - 1, col);
    }
  } else if (kind === 'code') {
    for (let i = 0; i < 4; i++) g.rect(x + 3 + (i % 2) * 2, y + 3 + i * 3, 4 + ((i + t) % 3) * 2, 1, i % 2 ? P.code : P.green);
  }
};
const desk = (g: Grid) => {
  g.rect(4, 42, 56, 2, P.woodHi); g.rect(4, 44, 56, 11, P.wood); g.rect(4, 44, 56, 1, P.woodSh); g.rect(4, 54, 56, 1, P.woodSh);
  g.rect(28, 47, 8, 3, P.woodSh); g.rect(31, 48, 2, 1, P.yellow);
  g.rect(3, 42, 1, 13, P.outline); g.rect(60, 42, 1, 13, P.outline); g.rect(4, 41, 56, 1, P.outline);
};
const mug = (g: Grid, x: number, y: number) => { g.rect(x, y, 5, 5, P.mug); g.rect(x + 1, y + 1, 3, 1, P.coffee); g.rect(x + 5, y + 1, 1, 3, P.mug); g.rect(x, y + 4, 5, 1, P.shoeSh); };
const steam = (g: Grid, x: number, y: number, t: number) => { for (let i = 0; i < 3; i++) { px(g, x + ((i + t) % 2), y - i * 2, P.steam); px(g, x + ((i + t + 1) % 2), y - i * 2 - 1, P.steam); } };
const sparkle = (g: Grid, x: number, y: number, c: RGBA = P.yellow) => { px(g, x, y, c); px(g, x - 1, y, c); px(g, x + 1, y, c); px(g, x, y - 1, c); px(g, x, y + 1, c); };
const zed = (g: Grid, x: number, y: number, s: number, c: RGBA = P.white) => { g.rect(x, y, s, 1, c); for (let i = 0; i < s; i++) px(g, x + s - 1 - i, y + i, c); g.rect(x, y + s - 1, s, 1, c); };
const exclaim = (g: Grid, x: number, y: number, c: RGBA = P.yellow) => { g.rect(x, y, 2, 5, c); g.rect(x, y + 6, 2, 2, c); };
const question = (g: Grid, x: number, y: number, c: RGBA = P.white) => { g.rect(x, y, 4, 1, c); g.rect(x + 3, y + 1, 1, 2, c); g.rect(x + 1, y + 3, 2, 1, c); g.rect(x + 1, y + 5, 1, 1, c); g.rect(x, y + 1, 1, 1, c); };
const note = (g: Grid, x: number, y: number, c: RGBA) => { g.rect(x, y + 4, 3, 2, c); g.rect(x + 2, y, 1, 5, c); g.rect(x + 2, y, 3, 1, c); };
const sweat = (g: Grid, x: number, y: number) => { px(g, x, y, P.blue); g.rect(x - 1, y + 1, 3, 2, P.blue); px(g, x, y + 3, P.blue); };
const dots = (g: Grid, x: number, y: number, n: number) => { g.rect(x - 2, y - 2, 17, 9, P.white); g.rect(x - 3, y - 1, 1, 7, P.white); g.rect(x + 15, y - 1, 1, 7, P.white); px(g, x + 1, y + 7, P.white); px(g, x, y + 8, P.white); for (let i = 0; i < n; i++) g.rect(x + 1 + i * 5, y + 2, 3, 3, P.pupil); };
const waves = (g: Grid, x: number, y: number, t: number) => { for (let i = 0; i < 3; i++) { if (i <= t % 4) { g.vline(x + i * 3, y - 2 - i, 5 + i * 2, P.green); } } };
const confetti = (g: Grid, t: number) => { const cols = [P.red, P.yellow, P.blue, P.green, P.pink, P.purple]; for (let i = 0; i < 14; i++) { const x = (i * 11 + 7) % 60 + 2, y = (i * 7 + t * 5) % 40 + 2; g.rect(x, y, 2, 2, cols[i % 6]); } };
const triangle = (g: Grid, x: number, y: number) => { for (let i = 0; i < 9; i++) g.rect(x + 4 - i / 2 | 0, y + i, 1 + i, 1, P.yellow); g.rect(x + 4, y + 3, 1, 3, P.outline); px(g, x + 4, y + 7, P.outline); };
const plug = (g: Grid, x: number, y: number, t: number) => { g.rect(x, y, 6, 4, P.metal); g.rect(x + 1, y - 2, 1, 2, P.metalDk); g.rect(x + 4, y - 2, 1, 2, P.metalDk); g.rect(x + 2, y + 4, 2, 3, P.metalDk); if (t % 2) g.rect(x + 7, y - 1, 3, 1, P.red); };
const speedLines = (g: Grid, t: number) => { for (let i = 0; i < 3; i++) g.rect(2 + (t % 2) * 2, 22 + i * 6, 9 - i * 2, 1, P.shoeSh); };
const laptopBack = (g: Grid, bobY = 0) => { g.rect(21, 34 + bobY, 22, 9, P.metal); g.rect(22, 35 + bobY, 20, 7, P.metalDk); g.rect(30, 37 + bobY, 4, 3, P.white); g.rect(20, 43, 24, 2, P.metal); g.rect(20, 33 + bobY, 24, 1, P.outline); };
const bookStack = (g: Grid) => { g.rect(6, 36, 14, 3, P.blue); g.rect(7, 33, 12, 3, P.book); g.rect(6, 39, 16, 3, P.green); g.rect(6, 36, 14, 1, P.shirt); };
const openBook = (g: Grid, t: number) => { g.rect(24, 37, 16, 5, P.bookPg); g.rect(31, 37, 2, 5, P.woodSh); g.rect(24, 41, 16, 1, P.book); for (let i = 0; i < 3; i++) { g.rect(26, 38 + i, 4, 1, P.shoeSh); g.rect(34, 38 + i, 4, 1, P.shoeSh); } if (t % 2) px(g, 36, 37, P.bookPg); };
const bulb = (g: Grid, x: number, y: number) => { g.rect(x, y, 5, 5, P.yellow); g.rect(x + 1, y + 5, 3, 2, P.metal); sparkle(g, x - 2, y - 2); sparkle(g, x + 7, y); };
const codeHolo = (g: Grid, x: number, y: number, t: number) => { g.rect(x, y, 13, 9, P.screenHi); g.rect(x, y, 13, 1, P.code); px(g, x + 3, y + 4, P.code); px(g, x + 2, y + 3, P.code); px(g, x + 2, y + 5, P.code); px(g, x + 9, y + 4, P.green); px(g, x + 10, y + 3, P.green); px(g, x + 10, y + 5, P.green); g.rect(x + 5, y + 2 + (t % 2), 1, 5, P.white); };

export interface Frame { pose: Pose; back?: Draw; front?: Draw; fx?: Draw; lying?: boolean; }
export interface AnimState { name: string; fps: number; loop: boolean; frames: Frame[]; }

const pz = (o: Partial<Pose>): Pose => ({ ...DEFAULT_POSE, ...o });

export function renderFrame(f: Frame, t = 0, outfit: Appearance = 'classic', character: CharacterStyle = 'memo'): Grid {
  const g = new Grid(FRAME_W, FRAME_H);
  f.back?.(g, t);
  if (f.lying) {
    // Mattress and pillow in side view, with the head resting sideways on the pillow.
    g.rect(2, 45, 60, 5, P.wood);
    g.rect(3, 50, 4, 5, P.woodSh);
    g.rect(57, 50, 4, 5, P.woodSh);
    g.rect(3, 42, 58, 4, P.shirtSh);
    g.rect(3, 35, 25, 8, P.pillow);
    g.rect(5, 33, 20, 3, P.white);

    const person = drawPerson(f.pose, outfit, character);
    const clothes = outfitPalette(outfit);
    for (let y = 0; y < 19; y++) {
      for (let x = 12; x < 36; x++) {
        if (person.opaque(x, y)) g.set(7 + y, 43 - (x - 12), person.get(x, y));
      }
    }

    const breath = t % 4 === 1 || t % 4 === 2 ? 1 : 0;
    const fold: RGBA = [113, 133, 196, 255];
    // The cheek meets a short neck and the near shoulder. The quilt starts at the ribs.
    g.rect(23, 32, 6, 6, P.skinSh);
    g.rect(25, 32, 5, 4, P.skin);
    g.rect(28, 29 - breath, 7, 3, clothes.jacketHi);
    g.rect(26, 32 - breath, 13, 10 + breath, clothes.jacket);
    g.rect(27, 40, 11, 3, clothes.jacketSh);
    g.rect(28, 33 - breath, 3, 3, clothes.shirtSh);

    // Shoulder, waist, bent knee and feet give the quilt its side profile.
    const quiltTop = [32,30,29,28,28,28,29,29,30,30,31,32,33,33,33,32,31,31,31,32,33,34,35,36,36,37,37,38];
    quiltTop.forEach((top, dx) => {
      const x = 33 + dx;
      const y = top - (dx < 9 ? breath : 0);
      const hem = dx < 23 ? 44 : 43;
      g.rect(x, y, 1, hem - y + 1, P.blanket);
      g.set(x, y, fold);
      g.set(x, hem, [46, 56, 103, 255]);
    });
    // His forearm rests across the near edge of the quilt.
    g.rect(28, 36 - breath, 5, 4, clothes.jacketHi);
    g.rect(30, 38 - breath, 6, 3, clothes.jacket);
    g.rect(35, 38 - breath, 4, 3, P.skinSh);
    g.rect(35, 37 - breath, 4, 2, P.skin);
    g.rect(47, 35, 3, 1, fold);
  } else {
    // Apply vertical movement after drawing so the person canvas cannot crop the hair.
    g.blit(drawPerson({ ...f.pose, dy: 0 }, outfit, character), 8, 10 + (f.pose.dy ?? 0));
  }
  f.front?.(g, t);
  f.fx?.(g, t);
  return g;
}

const F = (pose: Partial<Pose>, extra: Partial<Frame> = {}): Frame => ({ pose: pz(pose), ...extra });

const talkFrames = (): Frame[] => [
  F({ mouth: 'closed' }), F({ mouth: 'open', brow: 'up' }), F({ mouth: 'o' }), F({ mouth: 'open' }),
].map((f, i) => ({ ...f, fx: i === 1 ? (g: Grid) => sparkle(g, 52, 12, P.white) : undefined }));

export const STATE_NAMES = [
  'idle', 'walking', 'running', 'jumping', 'waving', 'listening', 'thinking', 'talking', 'typing', 'working',
  'studying', 'drinking_coffee', 'sleeping', 'dancing', 'market_analysis', 'trading', 'celebrating', 'warning', 'error',
] as const;
export type StateName = (typeof STATE_NAMES)[number];

export const STATES: Record<StateName, AnimState> = {
  idle: { name: 'idle', fps: 2, loop: true, frames: [
    F({}), F({ dy: 1 }), F({ eyes: 'closed' }), F({ dy: 1, brow: 'up' })] },
  walking: { name: 'walking', fps: 6, loop: true, frames: [
    F({ legs: 'walkA', lArm: 'down', rArm: 'down' }), F({ legs: 'stand', dy: -1 }), F({ legs: 'walkB' }), F({ legs: 'stand', dy: -1 })] },
  running: { name: 'running', fps: 10, loop: true, frames: [
    F({ legs: 'runA', lArm: 'out', rArm: 'down', mouth: 'open', dy: -1, brow: 'down' }, { fx: (g, t) => speedLines(g, t) }),
    F({ legs: 'runB', lArm: 'down', rArm: 'out', mouth: 'open', dy: -2, brow: 'down' }, { fx: (g, t) => speedLines(g, t + 1) })] },
  jumping: { name: 'jumping', fps: 6, loop: false, frames: [
    F({ dy: 2, mouth: 'closed', brow: 'down' }), F({ legs: 'jump', dy: -6, lArm: 'up', rArm: 'up', mouth: 'open', eyes: 'happy' }),
    F({ legs: 'jump', dy: -9, lArm: 'up', rArm: 'up', mouth: 'big', eyes: 'happy' }, { fx: (g) => { sparkle(g, 10, 8); sparkle(g, 54, 10); } }),
    F({ legs: 'jump', dy: -5, lArm: 'down', rArm: 'down', mouth: 'open' }), F({ dy: 2, mouth: 'smile' })] },
  waving: { name: 'waving', fps: 5, loop: true, frames: [
    F({ rArm: 'wave1', mouth: 'smile', eyes: 'happy' }), F({ rArm: 'wave2', mouth: 'open', eyes: 'happy' }),
    F({ rArm: 'wave1', mouth: 'smile', eyes: 'happy' }), F({ rArm: 'wave2', mouth: 'open' })] },
  listening: { name: 'listening', fps: 3, loop: true, frames: [
    F({ lArm: 'cup', look: -1, brow: 'up' }, { fx: (g, t) => waves(g, 8, 22, 0 + t) }),
    F({ lArm: 'cup', look: -1, brow: 'up' }, { fx: (g, t) => waves(g, 8, 22, 1 + t) }),
    F({ lArm: 'cup', look: -1, brow: 'up', eyes: 'wide' }, { fx: (g, t) => waves(g, 8, 22, 2 + t) }),
    F({ lArm: 'cup', look: -1, eyes: 'closed' }, { fx: (g, t) => waves(g, 8, 22, 3 + t) })].map((f) => ({ ...f, front: (g: Grid) => { g.rect(52, 40, 5, 7, P.green); g.rect(54, 47, 1, 3, P.green); g.rect(52, 50, 5, 1, P.green); } })) },
  thinking: { name: 'thinking', fps: 2, loop: true, frames: [
    F({ rArm: 'chin', brow: 'worry', look: 1, mouth: 'flat' }, { fx: (g) => dots(g, 38, 4, 1) }),
    F({ rArm: 'chin', brow: 'worry', look: 1, mouth: 'flat' }, { fx: (g) => dots(g, 38, 4, 2) }),
    F({ rArm: 'chin', brow: 'up', look: 1, mouth: 'flat' }, { fx: (g) => dots(g, 38, 4, 3) }),
    F({ rArm: 'chin', brow: 'down', look: 1, eyes: 'focus', mouth: 'flat' }, { fx: (g) => question(g, 50, 6) })] },
  talking: { name: 'talking', fps: 8, loop: true, frames: talkFrames() },
  typing: { name: 'typing', fps: 8, loop: true, frames: [
    F({ lArm: 'type1', rArm: 'type2', eyes: 'focus' }, { front: (g) => laptopBack(g, 0) }),
    F({ lArm: 'type2', rArm: 'type1', eyes: 'focus' }, { front: (g) => laptopBack(g, 0) }),
    F({ lArm: 'type1', rArm: 'type1', eyes: 'focus', dy: 0 }, { front: (g) => laptopBack(g, 0) }),
    F({ lArm: 'type2', rArm: 'type2', eyes: 'open', look: 0 }, { front: (g) => laptopBack(g, 0) })] },
  working: { name: 'working', fps: 4, loop: true, frames: [0, 1, 2, 3].map((i) => F({ lArm: i % 2 ? 'type1' : 'type2', rArm: i % 2 ? 'type2' : 'type1', eyes: 'focus', brow: 'down', headset: true },
    { front: (g, t) => { desk(g); laptopBack(g, -2); mug(g, 50, 36); steam(g, 52, 34, t); }, fx: (g, t) => codeHolo(g, 46, 12, t + i) })) },
  studying: { name: 'studying', fps: 2, loop: true, frames: [
    F({ lArm: 'type1', rArm: 'type2', eyes: 'focus', look: 0, mouth: 'flat' }, { front: (g, t) => { desk(g); bookStack(g); openBook(g, 0); } }),
    F({ lArm: 'type1', rArm: 'type2', eyes: 'sleepy', mouth: 'flat' }, { front: (g, t) => { desk(g); bookStack(g); openBook(g, 1); } }),
    F({ lArm: 'type1', rArm: 'type2', eyes: 'focus', brow: 'up' }, { front: (g, t) => { desk(g); bookStack(g); openBook(g, 0); }, fx: (g) => bulb(g, 46, 10) }),
    F({ lArm: 'type1', rArm: 'type2', eyes: 'open', mouth: 'smile' }, { front: (g, t) => { desk(g); bookStack(g); openBook(g, 1); }, fx: (g) => bulb(g, 46, 8) })] },
  drinking_coffee: { name: 'drinking_coffee', fps: 2, loop: true, frames: [
    F({ rArm: 'hold', mouth: 'smile' }, { front: (g, t) => { mug(g, 35, 40); steam(g, 37, 38, 0); } }),
    F({ rArm: 'sip', eyes: 'closed' }, { front: (g, t) => { mug(g, 36, 31); steam(g, 38, 29, 1); } }),
    F({ rArm: 'sip', eyes: 'happy', mouth: 'closed' }, { front: (g, t) => { mug(g, 36, 31); steam(g, 38, 29, 0); } }),
    F({ rArm: 'hold', eyes: 'happy', mouth: 'smile' }, { front: (g, t) => { mug(g, 35, 40); steam(g, 37, 38, 1); }, fx: (g) => sparkle(g, 52, 14) })] },
  sleeping: { name: 'sleeping', fps: 1, loop: true, frames: [0, 1, 2, 3].map((i) => F({ eyes: 'closed', mouth: i % 2 ? 'o' : 'closed', dy: 0 },
    { lying: true, fx: (g) => { zed(g, 11 + i * 3, 18 - i * 3, 3 + (i % 2)); if (i > 1) zed(g, 16 + i * 2, 18 - i, 4); } })) },
  dancing: { name: 'dancing', fps: 6, loop: true, frames: [
    F({ legs: 'danceA', lArm: 'up', rArm: 'down', eyes: 'happy', mouth: 'big', dy: -1 }, { fx: (g) => { note(g, 6, 12, P.pink); note(g, 52, 18, P.code); } }),
    F({ legs: 'stand', lArm: 'up', rArm: 'up', eyes: 'happy', mouth: 'open', dy: 0 }, { fx: (g) => { note(g, 8, 8, P.yellow); note(g, 50, 12, P.pink); } }),
    F({ legs: 'danceB', lArm: 'down', rArm: 'up', eyes: 'happy', mouth: 'big', dy: -1 }, { fx: (g) => { note(g, 5, 16, P.code); note(g, 54, 8, P.yellow); } }),
    F({ legs: 'stand', lArm: 'out', rArm: 'out', eyes: 'happy', mouth: 'open', dy: 1 }, { fx: (g) => { note(g, 10, 10, P.pink); note(g, 48, 16, P.green); } })] },
  market_analysis: { name: 'market_analysis', fps: 3, loop: true, frames: [0, 1, 2, 3].map((i) => F({ lArm: 'type1', rArm: 'type2', eyes: 'focus', brow: 'down', mouth: 'flat' },
    { front: (g, t) => { desk(g); monitor(g, 6, 26, 18, 13, 'candles', i); monitor(g, 40, 26, 18, 13, 'candles', i + 3); }, fx: (g) => { if (i % 2) sparkle(g, 32, 6, P.green); } })) },
  trading: { name: 'trading', fps: 4, loop: true, frames: [0, 1, 2, 3].map((i) => F({ lArm: i % 2 ? 'type1' : 'type2', rArm: i % 2 ? 'type2' : 'type1', eyes: i === 3 ? 'happy' : 'focus', brow: 'down', headset: true, mouth: i === 3 ? 'smile' : 'flat' },
    { front: (g) => { desk(g); monitor(g, 3, 24, 19, 14, 'candles', i); monitor(g, 41, 24, 19, 14, 'candles', i + 5); }, fx: (g) => { if (i === 3) { sparkle(g, 32, 5, P.green); g.rect(30, 8, 5, 1, P.green); } } })) },
  celebrating: { name: 'celebrating', fps: 6, loop: true, frames: [
    F({ legs: 'jump', dy: -5, lArm: 'up', rArm: 'up', eyes: 'happy', mouth: 'big' }, { fx: (g, t) => confetti(g, t) }),
    F({ legs: 'stand', dy: 0, lArm: 'up', rArm: 'up', eyes: 'happy', mouth: 'big' }, { fx: (g, t) => confetti(g, t + 1) }),
    F({ legs: 'jump', dy: -7, lArm: 'up', rArm: 'up', eyes: 'happy', mouth: 'open' }, { fx: (g, t) => confetti(g, t + 2) }),
    F({ legs: 'stand', dy: 1, lArm: 'up', rArm: 'up', eyes: 'happy', mouth: 'big' }, { fx: (g, t) => confetti(g, t + 3) })] },
  warning: { name: 'warning', fps: 4, loop: true, frames: [
    F({ eyes: 'wide', brow: 'worry', mouth: 'o', lArm: 'up', rArm: 'up' }, { fx: (g) => { triangle(g, 28, 0); sweat(g, 46, 20); } }),
    F({ eyes: 'wide', brow: 'worry', mouth: 'flat', lArm: 'up', rArm: 'up', dy: 1 }, { fx: (g) => { sweat(g, 47, 24); } }),
    F({ eyes: 'wide', brow: 'worry', mouth: 'o', lArm: 'up', rArm: 'up' }, { fx: (g) => { triangle(g, 28, 0); sweat(g, 46, 22); exclaim(g, 8, 14, P.red); } }),
    F({ eyes: 'wide', brow: 'worry', mouth: 'flat', lArm: 'up', rArm: 'up', dy: 1 }, { fx: (g) => { sweat(g, 47, 26); exclaim(g, 8, 14, P.red); } })] },
  error: { name: 'error', fps: 3, loop: true, frames: [
    F({ eyes: 'x', brow: 'worry', mouth: 'flat', lArm: 'pocket', rArm: 'pocket' }, { fx: (g, t) => { plug(g, 48, 40, 0); } }),
    F({ eyes: 'x', brow: 'worry', mouth: 'o', dy: 1 }, { fx: (g) => { plug(g, 48, 40, 1); sweat(g, 10, 20); } }),
    F({ eyes: 'x', brow: 'worry', mouth: 'flat' }, { fx: (g) => { plug(g, 48, 40, 0); exclaim(g, 10, 12, P.red); } }),
    F({ eyes: 'sleepy', brow: 'worry', mouth: 'flat', dy: 1 }, { fx: (g) => { plug(g, 48, 40, 1); sweat(g, 10, 22); } })] },
};

export function renderState(name: StateName, frameIndex: number, outfit: Appearance = 'classic', character: CharacterStyle = 'memo'): Grid {
  const st = STATES[name];
  return renderFrame(st.frames[frameIndex % st.frames.length], frameIndex, outfit, character);
}
