import { UNTRUSTED_TAG } from './content.js';
import type { AgentName } from './settings.js';

// Prompt caching (cost review 12/2026). Measured with `npm run measure:prefix -w server`: the
// shared system text has about 330 to 450 tokens and is below the smallest cacheable prefix of
// the current Claude models (512 tokens), so caching it alone saves nothing. The stable part of a
// request is the system text plus the task text up to the first data block; for about a third of
// the agents it reliably passes 512 tokens. A cache write costs 1.25 times the input price and
// only pays off when the same prefix is read again within five minutes. In normal operation each
// agent runs once per idea, so the gateway marks the prefix only where calls repeat back to back:
// evaluation runs and the import cleanup, which sends one batch after the other.

/** Smallest cacheable prefix of Claude Opus 5.6, Sonnet 5.6 and Haiku 5.5 (vendor docs, 29.12.2026). */
export const MIN_CACHE_TOKENS = 512;

/** Agents whose calls follow each other within minutes with the same prefix. */
export const REPEATING_AGENTS: ReadonlySet<AgentName> = new Set<AgentName>(['import_cleanup']);

/** Splits the task text at the first data block: the first part is the same for every call of the agent. */
export function splitPrompt(prompt: string): { stable: string; rest: string } {
  const cut = prompt.indexOf(`<${UNTRUSTED_TAG}`);
  if (cut <= 0) return { stable: '', rest: prompt };
  return { stable: prompt.slice(0, cut), rest: prompt.slice(cut) };
}

/** Lower estimate of the stable prefix in tokens (four characters per token). */
export function stablePrefixTokens(system: string, prompt: string): number {
  return Math.floor((system.length + splitPrompt(prompt).stable.length) / 4);
}

/** Whether marking the stable prefix for the cache is worth its write surcharge. */
export function cacheWorthwhile(call: { agent: AgentName; system: string; prompt: string; images?: unknown[]; evaluation?: boolean }): boolean {
  if (call.images?.length) return false;
  if (!call.evaluation && !REPEATING_AGENTS.has(call.agent)) return false;
  return stablePrefixTokens(call.system, call.prompt) >= MIN_CACHE_TOKENS;
}
