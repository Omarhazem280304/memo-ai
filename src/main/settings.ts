import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ProviderConfig } from '../core/ai/types.js';
import { OUTFIT_OPTIONS, OutfitId, ClothingSelection, DEFAULT_CLOTHING, CLOTHING_COLORS } from '../core/sprites/palette.js';

export interface Settings {
  scale: number; chatty: 'quiet' | 'normal' | 'chatty'; sounds: boolean; language: 'auto' | 'en' | 'ar'; outfit: OutfitId; clothing: ClothingSelection; girlEnabled: boolean; startWithWindows: boolean; paused: boolean; hidden: boolean;
  providers: ProviderConfig[]; trading: { backendUrl: string };
}
export const DEFAULT_SETTINGS: Settings = {
  scale: 2, chatty: 'normal', sounds: false, language: 'auto', outfit: 'classic', clothing: DEFAULT_CLOTHING, girlEnabled: true, startWithWindows: false, paused: false, hidden: false,
  providers: (['openai', 'anthropic', 'gemini', 'deepseek', 'omniroute', 'ollama'] as const).map((id) => ({ id, enabled: false, model: '' })),
  trading: { backendUrl: 'http://127.0.0.1:8765' },
};
export class SettingsStore {
  value: Settings;
  constructor(private path: string) {
    let disk: Partial<Settings> = {};
    if (existsSync(path)) { try { disk = JSON.parse(readFileSync(path, 'utf8')); } catch { /* corrupt -> defaults */ } }
    this.value = { ...DEFAULT_SETTINGS, ...disk,
      language: disk.language === 'en' || disk.language === 'ar' ? disk.language : 'auto',
      outfit: OUTFIT_OPTIONS.some((option) => option.id === disk.outfit) ? disk.outfit as OutfitId : 'classic',
      clothing: normalizeClothing(disk.clothing),
      girlEnabled: typeof disk.girlEnabled === 'boolean' ? disk.girlEnabled : true,
      scale: clamp(Number(disk.scale ?? 2), 1, 4) };
    for (const d of DEFAULT_SETTINGS.providers) if (!this.value.providers.find((p) => p.id === d.id)) this.value.providers.push(d);
  }
  set(patch: Partial<Settings>) { this.value = { ...this.value, ...patch, clothing: patch.clothing ? normalizeClothing(patch.clothing) : this.value.clothing, scale: clamp(Number(patch.scale ?? this.value.scale), 1, 4) }; this.save(); }
  save() {
    mkdirSync(dirname(this.path), { recursive: true });
    // API keys are never stored in settings.json (they live encrypted in the SecretStore)
    writeFileSync(this.path, JSON.stringify({ ...this.value, providers: this.value.providers.map(({ apiKey, ...p }) => p) }, null, 2));
  }
}
export function normalizeClothing(value: unknown): ClothingSelection {
  const v = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const colors = CLOTHING_COLORS.map((color) => color.id);
  return {
    top: v.top === 'hoodie' || v.top === 'tshirt' || v.top === 'jacket' ? v.top : DEFAULT_CLOTHING.top,
    topColor: colors.includes(v.topColor as any) ? v.topColor as ClothingSelection['topColor'] : DEFAULT_CLOTHING.topColor,
    pantsColor: colors.includes(v.pantsColor as any) ? v.pantsColor as ClothingSelection['pantsColor'] : DEFAULT_CLOTHING.pantsColor,
    cap: v.cap === 'baseball' || v.cap === 'beanie' || v.cap === 'none' ? v.cap : DEFAULT_CLOTHING.cap,
    capColor: colors.includes(v.capColor as any) ? v.capColor as ClothingSelection['capColor'] : DEFAULT_CLOTHING.capColor,
  };
}
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, Number.isFinite(n) ? n : a));
