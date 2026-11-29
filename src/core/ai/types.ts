export type ProviderId = 'openai' | 'anthropic' | 'gemini' | 'deepseek' | 'omniroute' | 'ollama';
export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }
export interface ProviderConfig {
  id: ProviderId; enabled: boolean; model: string; baseUrl?: string; apiKey?: string;
  /** USD per 1M tokens, user-configurable (never assumed). Unset => cost reported as null. */
  pricing?: { inputPerM: number; outputPerM: number };
}
export interface CompletionRequest { messages: ChatMessage[]; maxTokens?: number; temperature?: number; signal?: AbortSignal }
export interface Usage { inputTokens: number; outputTokens: number }
export interface CompletionResult { text: string; provider: ProviderId; model: string; usage: Usage; costUsd: number | null }
export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; headers: { get(n: string): string | null }; json(): Promise<any>; text(): Promise<string> }>;

export class ProviderError extends Error {
  constructor(message: string, readonly provider: ProviderId, readonly status?: number, readonly retryAfterMs?: number) { super(message); }
  get rateLimited() { return this.status === 429; }
  get retryable() { return this.status === 429 || (this.status !== undefined && this.status >= 500) || this.status === undefined; }
}
