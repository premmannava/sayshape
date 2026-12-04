/** Model prices and the cost of one conversation, for the colors eval's report. */
import type { Usage } from "../../src/model/stream";

export interface Prices {
  /** Dollars per input token and per output token. */
  prompt: number;
  completion: number;
  /** Dollars per input token read from or written to the prompt cache, when the server lists them. */
  cacheRead?: number;
  cacheWrite?: number;
}

export function costOf(u: Usage, p: Prices): number | undefined {
  if (u.promptTokens === undefined || u.completionTokens === undefined) return undefined;
  const read = u.cachedTokens ?? 0, written = u.cacheWriteTokens ?? 0;
  const plain = Math.max(0, u.promptTokens - read - written);
  return plain * p.prompt + read * (p.cacheRead ?? p.prompt) + written * (p.cacheWrite ?? p.prompt) + u.completionTokens * p.completion;
}

/** Dollars per token for each model, from OpenRouter's model list. Other servers: unknown. */
export async function pricesFor(url: string, models: string[]): Promise<Record<string, Prices>> {
  if (!/openrouter\.ai/.test(url)) return {};
  const res = await fetch(`${url}/models`).catch(() => null);
  if (!res?.ok) return {};
  const json = (await res.json()) as { data?: Array<{ id: string; pricing?: { prompt?: string; completion?: string; input_cache_read?: string; input_cache_write?: string } }> };
  const out: Record<string, Prices> = {};
  for (const m of json.data ?? []) {
    if (models.includes(m.id) && m.pricing?.prompt !== undefined && m.pricing.completion !== undefined) {
      const p = m.pricing;
      out[m.id] = {
        prompt: Number(p.prompt), completion: Number(p.completion),
        ...(p.input_cache_read !== undefined ? { cacheRead: Number(p.input_cache_read) } : {}),
        ...(p.input_cache_write !== undefined ? { cacheWrite: Number(p.input_cache_write) } : {}),
      };
    }
  }
  return out;
}
