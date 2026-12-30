// Time limits for requests of the web interface (state coverage L8, docs/release-0/ux/fuenf-zustaende-lueckenliste.md).
// Assumption, to be confirmed (docs/arbeitspakete.md, open point 13): 30 s for reading, 60 s for writing, 10 min for long operations.

/** Reading requests: they can be repeated safely. */
export const READ_LIMIT_MS = 30_000;
/** Writing requests: never repeated by the app, so they get more patience. */
export const WRITE_LIMIT_MS = 60_000;
/** AI, import, export and calls to other systems. One model call alone may take 300 s (AI_TIMEOUT_SECONDS). */
export const LONG_LIMIT_MS = 600_000;

/** Long reading requests: checking the whole audit log. */
const LONG_READS = [/^\/api\/admin\/audit\/verify$/];

/** Long writing requests. Everything below an `/ai/` segment counts as long, so new AI endpoints are covered. */
const LONG_WRITES = [
  /\/ai(\/|$)/,
  // AI outside of /ai/
  /\/translate$/,
  /^\/api\/portfolio\/ask$/,
  /^\/api\/admin\/process-proposal$/,
  /\/package\/generate$/,
  /^\/api\/radar\/(assign|digests\/run|problems\/csv|problems\/sources\/[^/]+\/run)$/,
  // import, export, bulk operations, uploads
  /\/import$/,
  /\/exports$/,
  /^\/api\/admin\/users\/bulk$/,
  /^\/api\/admin\/jobs\/run$/,
  /^\/api\/operator\/billing\/invoices\/generate$/,
  /\/attachments$/,
  // other systems (tickets, measured values)
  /\/handover$/,
  /\/measure$/,
];

/** Time limit in milliseconds for a request. */
export function limitFor(method: string, url: string): number {
  const path = url.split('?')[0];
  const read = method === 'GET';
  if ((read ? LONG_READS : LONG_WRITES).some((p) => p.test(path))) return LONG_LIMIT_MS;
  return read ? READ_LIMIT_MS : WRITE_LIMIT_MS;
}
