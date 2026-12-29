import { checkPrices } from './priceCheck.js';
import { defaultAiSettings } from './settings.js';

// Checks the default prices against the reference list (CI and before a release):
//   npm run check:prices -w server
// Exits with 1 on a deviation; a person then decides which price is right.

const today = new Date().toISOString().slice(0, 10);
const r = checkPrices(defaultAiSettings, today);
console.log(`Reference: ${r.source.repo} @ ${r.source.commit.slice(0, 12)}, fetched ${r.source.fetchedAt}${r.stale ? ' (stale, please update)' : ''}`);
for (const d of r.deviations) console.log(`DEVIATION ${d.model} ${d.field}: ours ${d.ours}, reference ${d.reference}`);
for (const m of r.unknown) console.log(`not in reference: ${m}`);
if (!r.deviations.length) console.log('No deviation.');
process.exit(r.deviations.length ? 1 : 0);
