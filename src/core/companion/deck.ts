/** Shuffled deck: every item is used once before reshuffling, and the last item never comes first again. */
export class Deck<T> {
  private queue: T[] = []; private last: T | undefined; private started = false;
  constructor(private items: T[], private rng: () => number = Math.random) { if (!items.length) throw new Error('empty deck'); }
  next(): T {
    if (!this.queue.length) this.refill();
    const v = this.queue.shift()!; this.last = v; this.started = true; return v;
  }
  private refill() {
    const a = [...this.items];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    if (this.started && a.length > 1 && a[0] === this.last) { const k = 1 + Math.floor(this.rng() * (a.length - 1)); [a[0], a[k]] = [a[k], a[0]]; }
    this.queue = a;
  }
  /** Position can be saved/restored so restarts do not repeat lines. */
  snapshot() { return { queue: [...this.queue], last: this.last, started: this.started }; }
  restore(s: { queue: T[]; last: T | undefined; started: boolean }) {
    this.queue = s.queue.filter((x) => this.items.includes(x)); this.last = s.last; this.started = s.started;
  }
}
