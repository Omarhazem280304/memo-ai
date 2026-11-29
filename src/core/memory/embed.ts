/** Local, dependency-free retrieval vectors: hashed character n-grams (works for English and Arabic).
 *  This is lexical-semantic, not a neural embedding. Swap in a real Embedder (Ollama/OpenAI/Gemini) via the interface. */
export interface Embedder { dim: number; embed(text: string): Float32Array }

const norm = (s: string) => s.toLowerCase().normalize('NFKD')
  .replace(/[\u064B-\u065F\u0670]/g, '')              // Arabic diacritics
  .replace(/[\u0623\u0625\u0622]/g, '\u0627').replace(/\u0649/g, '\u064A').replace(/\u0629/g, '\u0647') // alef/ya/ta marbuta variants
  .replace(/[^\p{L}\p{N}\s]/gu, ' ');

export class HashedNgramEmbedder implements Embedder {
  constructor(readonly dim = 512) {}
  embed(text: string): Float32Array {
    const v = new Float32Array(this.dim);
    for (const w of norm(text).split(/\s+/).filter(Boolean)) {
      const padded = `^${w}$`;
      this.bump(v, 'w:' + w, 2);
      for (let n = 3; n <= 4; n++) for (let i = 0; i + n <= padded.length; i++) this.bump(v, padded.slice(i, i + n), 1);
    }
    let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1;
    for (let i = 0; i < v.length; i++) v[i] /= s;
    return v;
  }
  private bump(v: Float32Array, key: string, wgt: number) {
    let h = 2166136261; for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
    v[(h >>> 0) % this.dim] += (h >>> 31 ? -1 : 1) * wgt;
  }
}
export function cosine(a: Float32Array, b: Float32Array): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
