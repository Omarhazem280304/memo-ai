import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Cipher abstraction. In the app this wraps Electron safeStorage (OS keystore: DPAPI on Windows). */
export interface Cipher { available(): boolean; encrypt(plain: string): Buffer; decrypt(data: Buffer): string }

/** API keys are only ever written encrypted. If no OS-backed cipher exists, saving is refused (never plaintext fallback). */
export class SecretStore {
  private cache: Record<string, string> | null = null;
  constructor(private path: string, private cipher: Cipher) {}
  private load(): Record<string, string> {
    if (this.cache) return this.cache;
    this.cache = existsSync(this.path) ? JSON.parse(readFileSync(this.path, 'utf8')) : {};
    return this.cache!;
  }
  set(name: string, value: string) {
    if (!this.cipher.available()) throw new Error('secure storage is not available on this system; refusing to store the key in plaintext');
    const m = this.load(); m[name] = this.cipher.encrypt(value).toString('base64');
    mkdirSync(dirname(this.path), { recursive: true }); writeFileSync(this.path, JSON.stringify(m), { mode: 0o600 });
  }
  get(name: string): string | undefined {
    const v = this.load()[name]; return v === undefined ? undefined : this.cipher.decrypt(Buffer.from(v, 'base64'));
  }
  delete(name: string) { const m = this.load(); delete m[name]; writeFileSync(this.path, JSON.stringify(m), { mode: 0o600 }); }
  names(): string[] { return Object.keys(this.load()); }
}
