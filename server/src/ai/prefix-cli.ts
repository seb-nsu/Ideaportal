import { MIN_CACHE_TOKENS, REPEATING_AGENTS, splitPrompt } from './promptCache.js';
import { probeCalls } from './promptVersion.js';
import { strictJsonSchema } from './jsonSchema.js';
import { AGENTS, AGENT_DEFAULTS } from './settings.js';

// Measures the stable prefix of every agent's request (prompt caching, cost review 12/2026):
// the system text plus the task text up to the first data block. Only this part is the same
// from call to call; everything after it holds the idea, sources or dialog. No model is called;
// tokens are estimated from characters (German text, 3 to 4 characters per token).
//
//   npm run measure:prefix -w server

function stablePrefix(system: string, prompt: string): { system: number; task: number } {
  return { system: system.length, task: splitPrompt(prompt).stable.length };
}

const rows = AGENTS.flatMap((agent) =>
  probeCalls(agent).map((c, i) => {
    const p = stablePrefix(c.system, c.prompt);
    const chars = p.system + p.task;
    const schema = JSON.stringify(strictJsonSchema(c.schema)).length;
    return {
      base: agent,
      agent: i ? `${agent} (${i + 1})` : agent,
      slot: AGENT_DEFAULTS[agent].slot,
      system: p.system,
      task: p.task,
      chars,
      schema,
      low: Math.floor(chars / 4),
      high: Math.ceil(chars / 3),
    };
  }),
);
console.log('| Agent | Stufe | Systemtext | Aufgabe bis Daten | Zeichen | Token (geschätzt) | Schema (Zeichen) | ≥ 512 sicher | wiederholt |');
console.log('| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |');
for (const r of rows)
  console.log(
    `| ${r.agent} | ${r.slot} | ${r.system} | ${r.task} | ${r.chars} | ${r.low}–${r.high} | ${r.schema} | ${r.low >= MIN_CACHE_TOKENS ? 'ja' : r.high >= MIN_CACHE_TOKENS ? 'grenzwertig' : 'nein'} | ${REPEATING_AGENTS.has(r.base) ? 'ja' : 'nur Testlauf'} |`,
  );
