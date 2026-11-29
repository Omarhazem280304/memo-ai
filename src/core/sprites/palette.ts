import { hex } from './raster.js';
// Palette sampled from the official "Desktop Buddy - Memo" character design sheet.
export const P = {
  hair: hex('#1b1411'), hairHi: hex('#2d221c'),
  skin: hex('#e9b27e'), skinSh: hex('#c98f5c'),
  beard: hex('#3b2a20'), brow: hex('#2a1c15'),
  eyeW: hex('#f6f2ea'), pupil: hex('#16100d'),
  mouth: hex('#6a2f26'), teeth: hex('#f6f2ea'),
  shirt: hex('#f4f1ea'), shirtSh: hex('#cfcac0'),
  jacket: hex('#1f1f24'), jacketHi: hex('#34343c'), jacketSh: hex('#141418'),
  pants: hex('#1c1c21'), pantsHi: hex('#2b2b32'),
  shoe: hex('#f7f7f7'), shoeSh: hex('#bfc0c8'),
  outline: hex('#0a0a0c'),
  // props / fx
  wood: hex('#8a5a33'), woodHi: hex('#a8743f'), woodSh: hex('#5e3b1f'),
  metal: hex('#8b8f99'), metalDk: hex('#4a4d57'), screen: hex('#1d2433'), screenHi: hex('#2e3a55'),
  code: hex('#5fd3ff'), green: hex('#34d17a'), red: hex('#ff5560'), yellow: hex('#ffd23f'), orange: hex('#ff9a3c'),
  white: hex('#ffffff'), steam: hex('#e8e8ee', 200), mug: hex('#f2f2f2'), coffee: hex('#6b3f24'),
  book: hex('#c0392b'), bookPg: hex('#f1e6c8'), blue: hex('#4aa3ff'), purple: hex('#a56bff'), pink: hex('#ff7fb2'),
  pillow: hex('#cfd8ff'), blanket: hex('#3b4a8c'),
};

export type OutfitId = 'classic' | 'sky' | 'forest' | 'burgundy' | 'sand';
export type TopStyle = 'hoodie' | 'tshirt' | 'jacket';
export type CapStyle = 'none' | 'baseball' | 'beanie';
export type ClothingColor = 'black' | 'navy' | 'blue' | 'green' | 'red' | 'purple' | 'pink' | 'beige' | 'white' | 'gray';
export interface ClothingSelection { top: TopStyle; topColor: ClothingColor; pantsColor: ClothingColor; cap: CapStyle; capColor: ClothingColor }
export type Appearance = OutfitId | ClothingSelection;
export const DEFAULT_CLOTHING: ClothingSelection = { top: 'jacket', topColor: 'black', pantsColor: 'black', cap: 'none', capColor: 'black' };
export const CLOTHING_COLORS: { id: ClothingColor; label: string }[] = [
  { id: 'black', label: 'Black' }, { id: 'navy', label: 'Navy' }, { id: 'blue', label: 'Blue' },
  { id: 'green', label: 'Green' }, { id: 'red', label: 'Red' }, { id: 'purple', label: 'Purple' },
  { id: 'pink', label: 'Pink' }, { id: 'beige', label: 'Beige' }, { id: 'white', label: 'White' }, { id: 'gray', label: 'Gray' },
];
export const OUTFIT_OPTIONS: { id: OutfitId; label: string }[] = [
  { id: 'classic', label: 'Classic black jacket' },
  { id: 'sky', label: 'Sky blue hoodie' },
  { id: 'forest', label: 'Forest green jacket' },
  { id: 'burgundy', label: 'Burgundy jacket' },
  { id: 'sand', label: 'Sand beige jacket' },
];
type ClothingPalette = Pick<typeof P, 'shirt' | 'shirtSh' | 'jacket' | 'jacketHi' | 'jacketSh' | 'pants' | 'pantsHi' | 'shoe' | 'shoeSh'> & { top: TopStyle; cap: CapStyle; capColor: RGBA };
const COLOR_SET: Record<ClothingColor, [string, string, string]> = {
  black: ['#202027', '#3a3a45', '#111116'], navy: ['#243b5a', '#3c5b7f', '#17263b'], blue: ['#3278b8', '#5799d2', '#22537f'],
  green: ['#32724e', '#57916b', '#214b33'], red: ['#b83b48', '#d65b67', '#7c2731'], purple: ['#7447a8', '#946cc4', '#4f3177'],
  pink: ['#d45d91', '#e783ad', '#984167'], beige: ['#a98256', '#c5a477', '#765b3d'], white: ['#e8e7e2', '#ffffff', '#c7c6c0'], gray: ['#72737b', '#95969e', '#515159'],
};
type RGBA = [number, number, number, number];
const colorPalette = (id: ClothingColor) => COLOR_SET[id] ?? COLOR_SET.black;
function colorRgba(value: string): RGBA { const n = Number.parseInt(value.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255]; }
function selectedPalette(selection: ClothingSelection): ClothingPalette {
  const top = colorPalette(selection.topColor), pants = colorPalette(selection.pantsColor), cap = colorPalette(selection.capColor);
  return { top: selection.top, cap: selection.cap, capColor: colorRgba(cap[0]), shirt: selection.top === 'tshirt' ? colorRgba(top[0]) : hex('#f4f1ea'), shirtSh: selection.top === 'tshirt' ? colorRgba(top[2]) : hex('#cfcac0'),
    jacket: colorRgba(top[0]), jacketHi: colorRgba(top[1]), jacketSh: colorRgba(top[2]), pants: colorRgba(pants[0]), pantsHi: colorRgba(pants[1]), shoe: P.shoe, shoeSh: P.shoeSh };
}
const OUTFITS: Record<OutfitId, ClothingPalette> = {
  classic: { ...selectedPalette(DEFAULT_CLOTHING) },
  sky: { ...selectedPalette({ ...DEFAULT_CLOTHING, topColor: 'blue', pantsColor: 'navy' }) },
  forest: { ...selectedPalette({ ...DEFAULT_CLOTHING, topColor: 'green', pantsColor: 'gray' }) },
  burgundy: { ...selectedPalette({ ...DEFAULT_CLOTHING, topColor: 'red', pantsColor: 'gray' }) },
  sand: { ...selectedPalette({ ...DEFAULT_CLOTHING, topColor: 'beige', pantsColor: 'black' }) },
};
export function outfitPalette(id: Appearance = 'classic'): ClothingPalette { return typeof id === 'object' ? selectedPalette(id) : OUTFITS[id] ?? OUTFITS.classic; }
