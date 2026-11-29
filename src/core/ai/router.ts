import { complete, needsApiKey } from './providers.js';
import { ChatMessage, CompletionRequest, CompletionResult, FetchLike, ProviderConfig, ProviderError, ProviderId } from './types.js';

export interface CostEntry { provider: ProviderId; model: string; inputTokens: number; outputTokens: number; costUsd: number | null; at: number }

/** Provider-independent brain: ordered providers, fallback on failure, 429/Retry-After handling, cost ledger. */
export class AIRouter {
  readonly ledger: CostEntry[] = [];
  private cooldownUntil = new Map<ProviderId, number>();
  constructor(private configs: ProviderConfig[], private fetchImpl: FetchLike,
              private now: () => number = Date.now, private sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
              private maxRetriesPerProvider = 1) {}

  setConfigs(c: ProviderConfig[]) { this.configs = c; }
  active(): ProviderConfig[] { return this.configs.filter((c) => c.enabled && (!needsApiKey(c.id) || !!c.apiKey) && !!c.model); }

  async testConnection(id: ProviderId): Promise<{ ok: boolean; error?: string; ms: number }> {
    const cfg = this.configs.find((c) => c.id === id); const t0 = this.now();
    if (!cfg) return { ok: false, error: 'not configured', ms: 0 };
    if (needsApiKey(id) && !cfg.apiKey) return { ok: false, error: 'missing API key', ms: 0 };
    try { await complete(cfg, { messages: [{ role: 'user', content: 'ping' }], maxTokens: 5 }, this.fetchImpl); return { ok: true, ms: this.now() - t0 }; }
    catch (e) { return { ok: false, error: (e as Error).message, ms: this.now() - t0 }; }
  }

  async chat(messages: ChatMessage[], opts: Partial<CompletionRequest> & { prefer?: ProviderId } = {}): Promise<CompletionResult> {
    let order = this.active();
    if (opts.prefer) order = [...order.filter((c) => c.id === opts.prefer), ...order.filter((c) => c.id !== opts.prefer)];
    if (!order.length) throw new ProviderError('no AI provider is configured and enabled', 'ollama');
    const errors: string[] = [];
    for (const cfg of order) {
      const cd = this.cooldownUntil.get(cfg.id) ?? 0;
      if (cd > this.now()) { errors.push(`${cfg.id}: cooling down after rate limit`); continue; }
      for (let attempt = 0; attempt <= this.maxRetriesPerProvider; attempt++) {
        try {
          const res = await complete(cfg, { ...opts, messages }, this.fetchImpl);
          this.ledger.push({ provider: res.provider, model: res.model, ...res.usage, costUsd: res.costUsd, at: this.now() });
          return res;
        } catch (e) {
          const pe = e instanceof ProviderError ? e : new ProviderError((e as Error).message, cfg.id);
          errors.push(`${cfg.id}: ${pe.message}`);
          if (pe.rateLimited) {
            const wait = pe.retryAfterMs ?? 2000;
            if (attempt < this.maxRetriesPerProvider && wait <= 10_000) { await this.sleep(wait); continue; }
            this.cooldownUntil.set(cfg.id, this.now() + Math.max(wait, 5000)); break;
          }
          if (!pe.retryable || attempt >= this.maxRetriesPerProvider) break;
        }
      }
    }
    throw new ProviderError(`all providers failed -> ${errors.join(' | ')}`, order[0].id);
  }

  totalCostUsd(): { known: number; unknownCalls: number } {
    return this.ledger.reduce((a, e) => e.costUsd === null ? { ...a, unknownCalls: a.unknownCalls + 1 } : { ...a, known: a.known + e.costUsd }, { known: 0, unknownCalls: 0 });
  }
}
