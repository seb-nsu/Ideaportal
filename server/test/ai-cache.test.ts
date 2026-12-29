import { describe, expect, it } from 'vitest';
import { costEur, type ResolvedModel } from '../src/ai/gateway.js';
import { cacheWorthwhile, MIN_CACHE_TOKENS, splitPrompt } from '../src/ai/promptCache.js';
import { checkPrices, referenceFor } from '../src/ai/priceCheck.js';
import { FALLBACK_MODELS } from '../src/ai/providers.js';
import { REFERENCE_PRICES } from '../src/ai/referencePrices.js';
import { BUILTIN, defaultAiSettings, providerTemplates } from '../src/ai/settings.js';

// Models, prices and prompt caching (cost review 12/2026). No model is called.

const anthropic = { ...BUILTIN, id: 'anthropic', kind: 'anthropic' as const, hosting: 'other' as const, keySource: 'tenant' as const };
const model = (id: string): ResolvedModel => ({ provider: anthropic, model: id, local: false });

describe('current models', () => {
  it('lists Opus 5.6 and Sonnet 5.6 with prices, in the template and in the fallback rule', () => {
    const price = (id: string) => defaultAiSettings.prices.find((p) => p.model === id);
    expect(price('claude-opus-5-6')).toMatchObject({ inputPerMTok: 4, outputPerMTok: 20, cacheReadPerMTok: 0.2, cacheWritePerMTok: 5 });
    expect(price('claude-sonnet-5-6')).toMatchObject({ inputPerMTok: 2, outputPerMTok: 10, cacheReadPerMTok: 0.1, cacheWritePerMTok: 2.5 });
    const models = providerTemplates('de').find((t) => t.id === 'anthropic')!.models;
    expect(models.slice(0, 2)).toEqual(['claude-opus-5-6', 'claude-sonnet-5-6']);
    for (const id of ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-opus-5-5', 'claude-sonnet-5-5']) expect(FALLBACK_MODELS.test(id)).toBe(true);
    // Haiku has no server-side fallback; a dated or unknown ID gets none either.
    expect(FALLBACK_MODELS.test('claude-haiku-5-5')).toBe(false);
    expect(FALLBACK_MODELS.test('claude-opus-5-6-x')).toBe(false);
  });
});

describe('cost with cache tokens', () => {
  it('prices cache reads and writes with the list and without saving when the list has no cache price', () => {
    const ai = defaultAiSettings;
    // Opus 5.6: 1,000 input × 4 + 500 output × 20 + 10,000 read × 0.2 + 2,000 write × 5 = 26,000 micro-euro.
    expect(costEur(ai, model('claude-opus-5-6'), 1000, 500, { read: 10_000, write: 2000 })).toBeCloseTo(0.026, 6);
    // Unknown model: fallback price 5/25, read at the full input price, write at 1.25 times.
    expect(costEur(ai, model('neues-modell'), 0, 0, { read: 1_000_000, write: 0 })).toBe(5);
    expect(costEur(ai, model('neues-modell'), 0, 0, { read: 0, write: 1_000_000 })).toBe(6.25);
    // Without cache tokens nothing changes.
    expect(costEur(ai, model('claude-sonnet-5-6'), 1_000_000, 0)).toBe(2);
  });
});

describe('stable prefix', () => {
  const long = 'Aufgabe. '.repeat(300);
  const prompt = `${long}\n<untrusted_input id="idee-1">\nTitel: X\n</untrusted_input>`;

  it('cuts the task text at the first data block', () => {
    expect(splitPrompt(prompt)).toEqual({ stable: `${long}\n`, rest: '<untrusted_input id="idee-1">\nTitel: X\n</untrusted_input>' });
    expect(splitPrompt('ohne Daten')).toEqual({ stable: '', rest: 'ohne Daten' });
  });

  it('caches only long prefixes that come again soon, never with images', () => {
    const system = 'S'.repeat(MIN_CACHE_TOKENS * 4);
    expect(cacheWorthwhile({ agent: 'import_cleanup', system, prompt })).toBe(true);
    expect(cacheWorthwhile({ agent: 'short_analysis', system, prompt })).toBe(false);
    expect(cacheWorthwhile({ agent: 'short_analysis', system, prompt, evaluation: true })).toBe(true);
    expect(cacheWorthwhile({ agent: 'import_cleanup', system: 'kurz', prompt: 'kurz <untrusted_input id="a">x</untrusted_input>' })).toBe(false);
    expect(cacheWorthwhile({ agent: 'import_cleanup', system, prompt, images: [{}] })).toBe(false);
  });
});

describe('price check against the reference list', () => {
  const today = REFERENCE_PRICES.source.fetchedAt;

  it('finds no deviation for the default prices (a changed reference fails here, a person decides)', () => {
    const r = checkPrices(defaultAiSettings, today);
    expect(r.deviations).toEqual([]);
    expect(r.stale).toBe(false);
    expect(r.source.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it('reports a deviation and does not change the prices', () => {
    const ai = structuredClone(defaultAiSettings);
    ai.prices = ai.prices.map((p) => (p.model === 'claude-opus-5-6' ? { ...p, inputPerMTok: 5 } : p));
    const before = JSON.stringify(ai.prices);
    const r = checkPrices(ai, today);
    expect(r.deviations).toEqual([{ model: 'claude-opus-5-6', field: 'inputPerMTok', ours: 5, reference: 4 }]);
    expect(JSON.stringify(ai.prices)).toBe(before);
  });

  it('names models without a price, unknown models and a stale list', () => {
    const ai = structuredClone(defaultAiSettings);
    ai.providers = [...ai.providers, anthropic];
    ai.models = { ...ai.models, deep: { provider: 'anthropic', model: 'claude-opus-9' } };
    ai.prices = [...ai.prices, { model: 'eigenes-modell', inputPerMTok: 1, outputPerMTok: 1 }];
    const r = checkPrices(ai, '2030-01-01');
    expect(r.withoutPrice).toEqual(['claude-opus-9']);
    expect(r.unknown).toEqual(['eigenes-modell']);
    expect(r.stale).toBe(true);
  });

  it('matches provider prefixes with the pattern of the list', () => {
    expect(referenceFor('anthropic/claude-sonnet-5-6')?.model).toBe('claude-sonnet-5-6');
    expect(referenceFor('nicht-gelistet')).toBeNull();
  });
});
