import { ChatMessage, CompletionRequest, CompletionResult, FetchLike, ProviderConfig, ProviderError, ProviderId } from './types.js';

export const DEFAULT_BASE_URLS: Record<ProviderId, string> = {
  openai: 'https://api.openai.com/v1', anthropic: 'https://api.anthropic.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta', deepseek: 'https://api.deepseek.com/v1',
  omniroute: 'http://localhost:20128/v1', ollama: 'http://localhost:11434/v1',
};

export function costOf(cfg: ProviderConfig, inTok: number, outTok: number): number | null {
  if (!cfg.pricing) return null;
  return (inTok * cfg.pricing.inputPerM + outTok * cfg.pricing.outputPerM) / 1e6;
}

function retryAfter(h: { get(n: string): string | null }): number | undefined {
  const v = h.get('retry-after'); if (!v) return undefined;
  const s = Number(v); return Number.isFinite(s) ? s * 1000 : undefined;
}
async function post(cfg: ProviderConfig, f: FetchLike, url: string, headers: Record<string, string>, body: unknown, signal?: AbortSignal) {
  let res;
  try { res = await f(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal }); }
  catch (e) { throw new ProviderError(`network error: ${(e as Error).message}`, cfg.id); }
  if (!res.ok) throw new ProviderError(`HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`, cfg.id, res.status, retryAfter(res.headers));
  return res.json();
}

/** OpenAI, DeepSeek, OmniRoute and Ollama all speak the OpenAI chat-completions dialect. */
async function openAICompatible(cfg: ProviderConfig, req: CompletionRequest, f: FetchLike): Promise<CompletionResult> {
  const base = (cfg.baseUrl ?? DEFAULT_BASE_URLS[cfg.id]).replace(/\/$/, '');
  const headers: Record<string, string> = cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {};
  const j = await post(cfg, f, `${base}/chat/completions`, headers,
    { model: cfg.model, messages: req.messages, max_tokens: req.maxTokens ?? 1000, temperature: req.temperature ?? 0.7 }, req.signal);
  const text = j?.choices?.[0]?.message?.content;
  if (typeof text !== 'string') throw new ProviderError('malformed response', cfg.id);
  const u = { inputTokens: j.usage?.prompt_tokens ?? 0, outputTokens: j.usage?.completion_tokens ?? 0 };
  return { text, provider: cfg.id, model: cfg.model, usage: u, costUsd: costOf(cfg, u.inputTokens, u.outputTokens) };
}

async function anthropic(cfg: ProviderConfig, req: CompletionRequest, f: FetchLike): Promise<CompletionResult> {
  const base = (cfg.baseUrl ?? DEFAULT_BASE_URLS.anthropic).replace(/\/$/, '');
  const system = req.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const msgs = req.messages.filter((m) => m.role !== 'system');
  const j = await post(cfg, f, `${base}/messages`, { 'x-api-key': cfg.apiKey ?? '', 'anthropic-version': '2023-06-01' },
    { model: cfg.model, max_tokens: req.maxTokens ?? 1000, temperature: req.temperature ?? 0.7, ...(system ? { system } : {}), messages: msgs }, req.signal);
  const text = Array.isArray(j?.content) ? j.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('') : undefined;
  if (typeof text !== 'string') throw new ProviderError('malformed response', cfg.id);
  const u = { inputTokens: j.usage?.input_tokens ?? 0, outputTokens: j.usage?.output_tokens ?? 0 };
  return { text, provider: cfg.id, model: cfg.model, usage: u, costUsd: costOf(cfg, u.inputTokens, u.outputTokens) };
}

async function gemini(cfg: ProviderConfig, req: CompletionRequest, f: FetchLike): Promise<CompletionResult> {
  const base = (cfg.baseUrl ?? DEFAULT_BASE_URLS.gemini).replace(/\/$/, '');
  const system = req.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents = req.messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const j = await post(cfg, f, `${base}/models/${cfg.model}:generateContent`, { 'x-goog-api-key': cfg.apiKey ?? '' },
    { contents, ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), generationConfig: { maxOutputTokens: req.maxTokens ?? 1000, temperature: req.temperature ?? 0.7 } }, req.signal);
  const parts = j?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts) ? parts.map((p: any) => p.text ?? '').join('') : undefined;
  if (typeof text !== 'string') throw new ProviderError('malformed response', cfg.id);
  const u = { inputTokens: j.usageMetadata?.promptTokenCount ?? 0, outputTokens: j.usageMetadata?.candidatesTokenCount ?? 0 };
  return { text, provider: cfg.id, model: cfg.model, usage: u, costUsd: costOf(cfg, u.inputTokens, u.outputTokens) };
}

export function complete(cfg: ProviderConfig, req: CompletionRequest, f: FetchLike): Promise<CompletionResult> {
  if (cfg.id === 'anthropic') return anthropic(cfg, req, f);
  if (cfg.id === 'gemini') return gemini(cfg, req, f);
  return openAICompatible(cfg, req, f);
}
export const needsApiKey = (id: ProviderId) => id !== 'ollama' && id !== 'omniroute';
