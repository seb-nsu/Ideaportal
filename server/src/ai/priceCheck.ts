import { REFERENCE_PRICES } from './referencePrices.js';
import type { AiSettings } from './settings.js';

// Price check (cost review 12/2026): the prices of a workspace are compared with a maintained
// reference list (Langfuse, see referencePrices.ts and tools/update-reference-prices.mjs). A
// deviation is reported, never taken over silently: the contract of a workspace can differ from
// the list price, and the reference list itself can be wrong. Workspace prices are in euro, the
// reference in US dollars; like the defaults, the check compares them 1:1 (assumption).

/** Relative difference that counts as a deviation (rounding of the list prices). */
export const PRICE_TOLERANCE = 0.01;
/** Age after which the reference list counts as stale and should be updated. */
export const REFERENCE_MAX_AGE_DAYS = 90;

type Field = 'inputPerMTok' | 'outputPerMTok' | 'cacheReadPerMTok' | 'cacheWritePerMTok';
const FIELDS: Field[] = ['inputPerMTok', 'outputPerMTok', 'cacheReadPerMTok', 'cacheWritePerMTok'];

export interface PriceDeviation {
  model: string;
  field: Field;
  ours: number;
  reference: number;
}

export interface PriceCheck {
  source: { repo: string; commit: string; fetchedAt: string };
  stale: boolean;
  deviations: PriceDeviation[];
  /** Models of the workspace that the reference list does not know (own models, other vendors). */
  unknown: string[];
  /** Models chosen for a task without a price: they count with the fallback price. */
  withoutPrice: string[];
}

type Reference = (typeof REFERENCE_PRICES.models)[number];

/** Reference entry of a model: the exact name first, then the pattern of the list. */
export function referenceFor(model: string): Reference | null {
  const exact = REFERENCE_PRICES.models.find((r) => r.model === model);
  if (exact) return exact;
  return REFERENCE_PRICES.models.find((r) => new RegExp(r.pattern, 'i').test(model)) ?? null;
}

const differs = (a: number, b: number) => Math.abs(a - b) > Math.max(Math.abs(b) * PRICE_TOLERANCE, 1e-9);

export function checkPrices(ai: Pick<AiSettings, 'prices' | 'models' | 'agents' | 'providers'>, today: string): PriceCheck {
  const deviations: PriceDeviation[] = [];
  const unknown: string[] = [];
  for (const p of ai.prices) {
    if (p.model === 'regelbasiert') continue;
    const ref = referenceFor(p.model);
    if (!ref) {
      unknown.push(p.model);
      continue;
    }
    for (const field of FIELDS) {
      const ours = p[field];
      const reference = (ref as Partial<Record<Field, number>>)[field];
      // A missing cache price in the workspace is no deviation: it is counted without saving (gateway.costEur).
      if (ours === undefined || reference === undefined) continue;
      if (differs(ours, reference)) deviations.push({ model: p.model, field, ours, reference });
    }
  }
  const external = new Set(ai.providers.filter((p) => p.kind !== 'builtin').map((p) => p.id));
  const chosen = [...Object.values(ai.models), ...Object.values(ai.agents).flatMap((a) => (a?.model ? [a.model] : []))]
    .filter((m) => external.has(m.provider))
    .map((m) => m.model);
  const priced = new Set(ai.prices.map((p) => p.model));
  const withoutPrice = [...new Set(chosen.filter((m) => !priced.has(m)))];
  const age = (Date.parse(today) - Date.parse(REFERENCE_PRICES.source.fetchedAt)) / 86_400_000;
  return {
    source: { repo: REFERENCE_PRICES.source.repo, commit: REFERENCE_PRICES.source.commit, fetchedAt: REFERENCE_PRICES.source.fetchedAt },
    stale: age > REFERENCE_MAX_AGE_DAYS,
    deviations,
    unknown,
    withoutPrice,
  };
}
