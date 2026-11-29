import { Grid, RGBA } from './raster.js';
import { Appearance, outfitPalette, P as BASE_P } from './palette.js';

/** Person canvas: 32x44 body (per the Kimbo spec) plus margin for raised arms / curls. */
export const BODY_W = 32, BODY_H = 44, PCAN_W = 48, PCAN_H = 46, OX = 8, OY = 1;

export type Eyes = 'open' | 'closed' | 'happy' | 'focus' | 'wide' | 'x' | 'sleepy';
export type Brow = 'neutral' | 'up' | 'down' | 'worry';
export type Mouth = 'closed' | 'open' | 'smile' | 'flat' | 'o' | 'big';
export type Arm = 'down' | 'up' | 'wave1' | 'wave2' | 'cup' | 'sip' | 'hold' | 'chin' | 'type1' | 'type2' | 'pocket' | 'out';
export type Legs = 'stand' | 'walkA' | 'walkB' | 'runA' | 'runB' | 'jump' | 'danceA' | 'danceB';
export type CharacterStyle = 'memo' | 'girl';
export interface Pose {
  eyes: Eyes; brow: Brow; mouth: Mouth; lArm: Arm; rArm: Arm; legs: Legs;
  look?: -1 | 0 | 1; dy?: number; headset?: boolean; sunglasses?: boolean;
}
export const DEFAULT_POSE: Pose = { eyes: 'open', brow: 'neutral', mouth: 'closed', lArm: 'down', rArm: 'down', legs: 'stand' };

export function drawPerson(pose: Pose, outfit: Appearance = 'classic', character: CharacterStyle = 'memo'): Grid {
  const clothes = outfitPalette(outfit);
  const P = { ...BASE_P, ...clothes };
  const g = new Grid(PCAN_W, PCAN_H);
  const dy = pose.dy ?? 0;
  const r = (x: number, y: number, w: number, h: number, c: RGBA) => g.rect(OX + x, OY + y + dy, w, h, c);
  const pxl = (x: number, y: number, c: RGBA) => g.set(OX + x, OY + y + dy, c);

  // ---------- legs & shoes (drawn first, torso overlaps hips) ----------
  const leg = (x: number, lift: number, shift: number) => {
    r(x + shift, 32, 9, 8 - lift, P.pants); r(x + shift, 32, 2, 8 - lift, P.pantsHi);
    const sy = 40 - lift;
    r(x + shift - (x < 16 ? 2 : -0), sy, 11, 4, P.shoe); r(x + shift - (x < 16 ? 2 : -0), sy + 3, 11, 1, P.shoeSh);
    r(x + shift - (x < 16 ? 2 : -0), sy, 11, 1, P.shoe);
  };
  const L = (lift = 0, shift = 0) => leg(6, lift, shift), R = (lift = 0, shift = 0) => leg(17, lift, shift);
  switch (pose.legs) {
    case 'walkA': L(2, 1); R(0, 0); break;
    case 'walkB': L(0, 0); R(2, -1); break;
    case 'runA': L(5, 3); R(0, -2); break;
    case 'runB': L(0, 2); R(5, -3); break;
    case 'jump': L(4, -1); R(4, 1); break;
    case 'danceA': L(3, 0); R(0, 1); break;
    case 'danceB': L(0, -1); R(3, 0); break;
    default: L(); R();
  }
  r(6, 32, 20, 3, P.pants); // hips
  if (character === 'girl') { r(5, 29, 22, 8, P.jacket); r(6, 30, 20, 1, P.jacketHi); r(7, 36, 18, 1, P.jacketSh); }

  // ---------- torso: selectable jacket, hoodie or T-shirt ----------
  if (clothes.top === 'jacket') {
    r(3, 19, 26, 13, P.jacket); r(3, 19, 26, 1, P.jacketHi);
    r(12, 19, 8, 13, P.shirt); r(12, 24, 8, 1, P.shirtSh); r(12, 29, 8, 1, P.shirtSh);
    r(11, 20, 1, 12, P.jacketHi); r(20, 20, 1, 12, P.jacketHi);
    r(7, 19, 5, 2, P.jacketHi); r(20, 19, 5, 2, P.jacketHi);
    r(6, 28, 4, 3, P.jacketSh); r(22, 28, 4, 3, P.jacketSh);
    r(5, 21, 4, 1, P.jacketHi); r(23, 21, 4, 1, P.jacketHi);
  } else if (clothes.top === 'hoodie') {
    r(6, 17, 20, 6, P.jacketSh); r(8, 16, 16, 4, P.jacketHi); // hood behind neck
    r(3, 19, 26, 13, P.jacket); r(3, 19, 26, 1, P.jacketHi);
    r(8, 27, 16, 4, P.jacketSh); r(9, 27, 14, 1, P.jacketHi); // front pocket
    r(13, 19, 1, 5, P.shirtSh); r(18, 19, 1, 5, P.shirtSh); // drawstrings
  } else {
    r(3, 19, 26, 13, P.shirt); r(3, 19, 26, 1, P.shirtSh);
    r(7, 19, 5, 3, P.shirtSh); r(20, 19, 5, 3, P.shirtSh); // short sleeves
    r(13, 20, 6, 1, P.jacketSh); // collar
    r(13, 25, 6, 3, P.jacketHi); r(14, 26, 4, 1, P.jacketSh); // tiny shirt graphic
  }
  // neck / V
  r(13, 17, 6, 3, P.skinSh); r(14, 19, 4, 1, P.skin);
  if (character === 'girl') { r(13, 20, 6, 2, P.red); pxl(15, 22, P.red); }

  // ---------- arms ----------
  const sleeveColor = clothes.top === 'tshirt' ? P.shirt : P.jacket;
  const sleeveHi = clothes.top === 'tshirt' ? P.shirtSh : P.jacketHi;
  const sleeve = (x: number, y: number, w: number, h: number) => { r(x, y, w, h, sleeveColor); r(x, y, 1, h, sleeveHi); };
  const hand = (x: number, y: number, w = 3, h = 3) => { r(x, y, w, h, P.skin); r(x, y + h - 1, w, 1, P.skinSh); };
  const arm = (side: 'L' | 'R', a: Arm, frame: number) => {
    const m = side === 'L' ? 1 : -1; // mirror helper
    const X = (x: number, w: number) => (side === 'L' ? x : BODY_W - x - w);
    switch (a) {
      case 'down': sleeve(X(0, 3), 20, 3, 11); hand(X(0, 3), 31); break;
      case 'pocket': sleeve(X(0, 3), 20, 3, 10); break;
      case 'up': sleeve(X(0, 3), 8, 3, 12); hand(X(0, 3), 5); break;
      case 'wave1': sleeve(X(0, 3), 10, 3, 10); hand(X(0 + (side === 'R' ? -1 : 1), 3), 7); break;
      case 'wave2': sleeve(X(0, 3), 10, 3, 10); hand(X(0 + (side === 'R' ? 2 : -2), 3), 7); break;
      case 'out': sleeve(X(0, 3), 20, 3, 6); r(X(-3, 3), 24, 3, 3, P.jacket); hand(X(-6, 3), 24); break;
      case 'cup': sleeve(X(0, 3), 14, 3, 8); hand(X(0 + (side === 'L' ? 3 : -3), 3), 9, 3, 4); break;
      case 'hold': sleeve(X(0, 3), 20, 3, 8); r(side === 'R' ? 21 : 8, 26, 8, 3, P.jacket); hand(side === 'R' ? 19 : 11, 25, 3, 4); break;
      case 'sip': sleeve(X(0, 3), 20, 3, 5); r(side === 'R' ? 21 : 8, 22, 8, 3, P.jacket); hand(side === 'R' ? 20 : 11, 19, 3, 4); break;
      case 'chin': sleeve(X(0, 3), 20, 3, 4); r(side === 'R' ? 20 : 9, 22, 9, 3, P.jacket); hand(side === 'R' ? 18 : 11, 17, 3, 4); break;
      case 'type1': case 'type2': {
        const d = a === 'type1' ? 0 : 1;
        sleeve(X(0, 3), 20, 3, 8); r(side === 'R' ? 17 : 6, 27, 12, 3, P.jacket);
        hand(side === 'R' ? 15 : 12, 27 + d, 3, 3); break;
      }
    }
    void m; void frame;
  };
  arm('L', pose.lArm, 0); arm('R', pose.rArm, 0);

  // ---------- head ----------
  r(5, 7, 2, 5, P.skinSh); r(25, 7, 2, 5, P.skinSh);                    // ears
  r(7, 4, 18, 11, P.skin); r(8, 15, 16, 1, P.skin); r(10, 16, 12, 1, P.skin); // face
  if (character === 'memo') {
    // Beard (short & full) + mustache.
    r(7, 10, 3, 5, P.beard); r(22, 10, 3, 5, P.beard);
    r(8, 12, 16, 3, P.beard); r(8, 15, 16, 1, P.beard); r(10, 16, 12, 1, P.beard); r(11, 17, 10, 1, P.beard);
    r(11, 11, 10, 2, P.beard);
  }
  // hair mass + curls, faded sides
  r(6, 0, 20, 4, P.hair); r(7, 3, 18, 2, P.hair);
  for (const bx of [5, 8, 11, 14, 17, 20, 23]) { r(bx, -1, 3, 2, P.hair); }
  r(4, 1, 2, 5, P.hair); r(26, 1, 2, 5, P.hair);
  for (const [cx, cy] of [[9, 4], [13, 4], [16, 5], [20, 4], [23, 4]] as const) pxl(cx, cy, P.hair);
  pxl(11, 1, P.hairHi); pxl(15, 0, P.hairHi); pxl(19, 1, P.hairHi); pxl(8, 2, P.hairHi); pxl(22, 2, P.hairHi);
  if (character === 'girl') { r(4, 4, 3, 13, P.hair); r(25, 4, 3, 13, P.hair); r(5, 14, 1, 2, P.hairHi); r(26, 14, 1, 2, P.hairHi); }
  if (clothes.cap === 'baseball') { r(5, -2, 22, 4, clothes.capColor); r(4, 2, 27, 1, clothes.capColor); r(24, 3, 7, 1, P.jacketHi); }
  else if (clothes.cap === 'beanie') { r(7, -2, 18, 2, clothes.capColor); r(5, 0, 22, 4, clothes.capColor); r(5, 3, 22, 1, P.jacketHi); }
  r(5, 6, 2, 3, hexFade()); r(25, 6, 2, 3, hexFade());                  // fade
  // nose
  r(15, 9, 2, 2, P.skinSh); r(14, 10, 4, 1, P.skinSh);
  // eyes + brows
  const ex = (pose.look ?? 0);
  const eye = (x: number) => {
    switch (pose.eyes) {
      case 'open': r(x, 7, 4, 3, P.eyeW); r(x + 1 + ex, 7, 2, 3, P.pupil); break;
      case 'wide': r(x, 6, 4, 4, P.eyeW); r(x + 1 + ex, 7, 2, 2, P.pupil); break;
      case 'focus': r(x, 8, 4, 2, P.eyeW); r(x + 1 + ex, 8, 2, 2, P.pupil); r(x, 7, 4, 1, P.skinSh); break;
      case 'sleepy': r(x, 8, 4, 2, P.eyeW); r(x + 1 + ex, 9, 2, 1, P.pupil); r(x, 7, 4, 1, P.skinSh); r(x, 8, 4, 1, P.skinSh); break;
      case 'closed': r(x, 9, 4, 1, P.pupil); break;
      case 'happy': pxl(x, 9, P.pupil); r(x + 1, 8, 2, 1, P.pupil); pxl(x + 3, 9, P.pupil); break;
      case 'x': pxl(x, 7, P.red); pxl(x + 3, 7, P.red); pxl(x + 1, 8, P.red); pxl(x + 2, 8, P.red); pxl(x + 1, 9, P.red); pxl(x + 2, 9, P.red); pxl(x, 10, P.red); pxl(x + 3, 10, P.red); break;
    }
  };
  eye(9); eye(19);
  const bTop = pose.brow === 'up' ? 4 : pose.brow === 'down' ? 6 : 5;
  const browL = (x: number, w: number, lean: number) => { r(x, bTop + 1, w, 1, P.brow); r(x, bTop + 1 + (lean > 0 ? 1 : 0), 1, 1, P.brow); r(x + w - 1, bTop + 1 + (lean < 0 ? 1 : 0), 1, 1, P.brow); r(x + 1, bTop, w - 2, 1, P.brow); };
  if (pose.brow === 'down') { browL(8, 6, 1); browL(18, 6, -1); }
  else if (pose.brow === 'worry') { browL(8, 6, -1); browL(18, 6, 1); }
  else { browL(8, 6, 0); browL(18, 6, 0); }
  if (pose.sunglasses) { r(8, 6, 7, 4, P.pupil); r(17, 6, 7, 4, P.pupil); r(15, 7, 2, 1, P.pupil); }
  // mouth
  switch (pose.mouth) {
    case 'closed': r(14, 14, 4, 1, P.mouth); break;
    case 'flat': r(13, 14, 6, 1, P.mouth); break;
    case 'smile': r(14, 14, 4, 1, P.mouth); pxl(13, 13, P.mouth); pxl(18, 13, P.mouth); break;
    case 'open': r(13, 13, 6, 3, P.mouth); r(13, 13, 6, 1, P.teeth); break;
    case 'big': r(12, 13, 8, 4, P.mouth); r(12, 13, 8, 1, P.teeth); r(14, 16, 4, 1, P.red); break;
    case 'o': r(14, 13, 4, 3, P.mouth); break;
  }
  if (pose.headset) { r(4, 4, 2, 9, P.metalDk); r(26, 4, 2, 9, P.metalDk); r(5, 0, 22, 1, P.metalDk); r(24, 12, 5, 1, P.metalDk); r(28, 12, 2, 2, P.metal); pxl(29, 14, P.green); }

  return g.outline(P.outline);
}
function hexFade(): RGBA { return [92, 66, 48, 255]; }

/** Lying-down render (sleeping): body rotated -90 degrees. */
export function renderLying(pose: Pose, outfit: Appearance = 'classic', character: CharacterStyle = 'memo'): Grid { return drawPerson(pose, outfit, character).rotateCCW(); }
