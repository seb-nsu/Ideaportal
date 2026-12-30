import { getLocale, t } from './i18n';
import { limitFor } from './requestLimits';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: unknown) {
    super(message);
  }
}

/** No usable answer: status 0 (time limit, no connection) or the status of an answer that is not JSON (e.g. from a proxy). */
function noAnswer(method: string, status: number, code: 'TIMEOUT' | 'NETWORK' | 'BAD_RESPONSE'): ApiError {
  const what = code === 'TIMEOUT' ? t('components.timeout') : code === 'NETWORK' ? t('components.network') : t('components.badResponse');
  // The server may have carried out a writing request without the answer reaching us. So say that and never repeat it here.
  return new ApiError(status, `${what} ${method === 'GET' ? t('components.tryAgain') : t('components.writeUnclear')}`, code);
}

/** True when loading again can help: no answer, overload or a server error; not for 403, 404 and the like. */
export function canRetry(e: unknown): boolean {
  if (!(e instanceof ApiError)) return true;
  return e.code === 'BAD_RESPONSE' || e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500;
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  // The limit covers the whole answer, including its body.
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), limitFor(method, url));
  let res: Response;
  let text: string;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: { 'accept-language': getLocale(), ...(body === undefined ? { 'x-requested-with': 'fetch' } : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: abort.signal,
    });
    text = await res.text();
  } catch {
    throw noAnswer(method, 0, abort.signal.aborted ? 'TIMEOUT' : 'NETWORK');
  } finally {
    clearTimeout(timer);
  }
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw noAnswer(method, res.status, 'BAD_RESPONSE');
  }
  if (!res.ok) throw new ApiError(res.status, data?.error ?? t('components.unknownError'), data?.code, data?.details);
  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T = { ok: boolean }>(url: string, body?: unknown) => request<T>('POST', url, body),
  patch: <T = { ok: boolean }>(url: string, body?: unknown) => request<T>('PATCH', url, body),
  put: <T = unknown>(url: string, body?: unknown) => request<T>('PUT', url, body),
  del: <T = { ok: boolean }>(url: string, body?: unknown) => request<T>('DELETE', url, body),
};

export type Role = 'submitter' | 'mentor' | 'triage' | 'committee' | 'lead' | 'implementer' | 'admin' | 'works_council' | 'controlling' | 'external' | 'user_admin';

export interface Me {
  // scopes (R3-29): roles held for some areas only, role → area IDs.
  user: { id: string; email: string; displayName: string; orgUnit: string | null; roles: Role[]; mfaEnabled: boolean; locale?: 'de' | 'en'; scopes?: Partial<Record<Role, string[]>> };
  mfaPending: boolean;
  mfaSetupRequired: boolean;
  onboarded: boolean;
  tenant: { name: string; slug: string };
  /** Signed in to the shared demo workspace. */
  demo?: boolean;
  /** 'oidc' or 'saml' after the company login (R3-26); then the identity provider handles the second factor. */
  authMethod?: 'password' | 'oidc' | 'saml';
}

export interface PublicConfig {
  signup: boolean;
  demo: boolean;
}

export interface TargetChannel {
  id: string;
  name: string;
  kind: string;
  contact: string;
  url: string;
}

export interface PublicSettings {
  topics: string[];
  targetChannels: TargetChannel[];
  deadlines: { gate1Workdays: number; elaborationWorkdays: number; reminderWorkdaysBefore: number; maxQuestionRounds: number; maxParkMonths: number };
  thresholds: { fastLaneMaxPersonDays: number; fastLaneMaxEuro: number; delegationMaxPersonDays: number; delegationMaxEuro: number };
  elaboration: {
    timeboxWeeks: number;
    mentorWarnActive: number;
    lockMinutes: number;
    meetingMaxIdeas: number;
    meetingPackWorkdays: number;
    experimentReminderWorkdays: number;
    impactReviewMonths: number;
  };
  texts: { privacyNotice: string; faq: { q: string; a: string }[] };
  lanes: Record<string, string>;
  minGroupSize: number;
  /** External participation and feature requests switched on (R3-19, R3-20). */
  external?: boolean;
  featureRequests?: boolean;
  today: string;
}

export interface IdeaListItem {
  id: string;
  number: number;
  title: string;
  topic: string | null;
  status: string;
  ideaType: 'internal' | 'product';
  /** Problem exchange (R3-31). */
  ideaKind?: 'idea' | 'problem';
  confidential: boolean;
  anonymous: boolean;
  authorName: string | null;
  supporters: number;
  comments: number;
  submittedAt: string | null;
  createdAt: string;
  /** Open answer deadline (usability review 10/2026). */
  dueOn?: string | null;
}

export interface Deadline {
  phase: 'gate1' | 'elaboration';
  dueOn: string;
  remainingWorkdays: number;
  light: 'green' | 'yellow' | 'red' | 'paused';
  paused: boolean;
}

export interface UserRef {
  id: string;
  displayName: string;
  orgUnit: string | null;
  email?: string;
}

/** Criterion of the weighted scorecard (R2-03) or a challenge jury (R2-35). */
export interface Criterion {
  id: string;
  label: string;
  question: string;
  weight: number;
  anchors: { 1: string; 3: string; 5: string };
}

export interface CustomField {
  id: string;
  label: string;
  type: 'text' | 'number' | 'select';
  options: string[];
  required: boolean;
}
