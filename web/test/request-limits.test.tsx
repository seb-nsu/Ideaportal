import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { ApiError, api, canRetry } from '../src/api';
import { ErrorBox, RetryBox, useAction, useLoad } from '../src/components';
import { t } from '../src/i18n';
import { Account } from '../src/pages/Account';
import { Submit } from '../src/pages/Submit';
import { LONG_LIMIT_MS, READ_LIMIT_MS, WRITE_LIMIT_MS, limitFor } from '../src/requestLimits';
import { SessionContext, type Session } from '../src/session';

// Time limits for requests and "load again" (state coverage L8 and L9).

type Answer = { status?: number; body?: unknown; raw?: string } | 'hang' | 'offline';

/** Fake fetch: `answer` decides per call; 'hang' never answers but obeys the abort signal like a browser. */
function fakeFetch(answer: (url: string, method: string, n: number) => Answer) {
  const calls: { url: string; method: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input);
      const method = init.method ?? 'GET';
      calls.push({ url, method });
      const a = answer(url, method, calls.length);
      if (a === 'offline') return Promise.reject(new TypeError('Failed to fetch'));
      if (a === 'hang') {
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        });
      }
      return Promise.resolve(new Response(a.raw ?? JSON.stringify(a.body ?? null), { status: a.status ?? 200 }));
    }),
  );
  return calls;
}

const session = {
  me: {
    user: { id: 'u1', email: 'a@b.example', displayName: 'Ada Test', orgUnit: null, roles: ['submitter'], mfaEnabled: false },
    mfaPending: false,
    mfaSetupRequired: false,
    onboarded: true,
    tenant: { name: 'Test', slug: 'test' },
  },
  settings: { today: '2026-12-30', topics: [], texts: { privacyNotice: '', faq: [] } },
  refresh: async () => undefined,
} as unknown as Session;

const Shell = ({ children, at = '/' }: { children: ReactNode; at?: string }) => (
  <MemoryRouter initialEntries={[at]}>
    <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
  </MemoryRouter>
);
const reloadButton = () => screen.queryByRole('button', { name: 'Erneut laden' });

describe('time limits', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('stops a reading request after its limit, once and with a clear text', async () => {
    const calls = fakeFetch(() => 'hang');
    const result = api.get('/api/ideas').catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(READ_LIMIT_MS - 1);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    const err = (await result) as ApiError;
    expect(err).toMatchObject({ status: 0, code: 'TIMEOUT', message: `${t('components.timeout')} ${t('components.tryAgain')}` });
    expect(calls).toHaveLength(1);
  });

  it('never sends a writing request twice and says that the result is unclear', async () => {
    const calls = fakeFetch(() => 'hang');
    const result = api.post('/api/ideas', { title: 'x' }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(READ_LIMIT_MS);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(LONG_LIMIT_MS);
    expect(((await result) as ApiError).message).toBe(`${t('components.timeout')} ${t('components.writeUnclear')}`);
    expect(calls).toHaveLength(1);
  });

  it('leaves no timer behind after an answer', async () => {
    fakeFetch(() => ({ body: [] }));
    await api.get('/api/ideas');
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('limits per request', () => {
  it.each([
    ['POST', '/api/ai/coach'],
    ['POST', '/api/ideas/1/ai/reply-draft'],
    ['POST', '/api/admin/import/ai/preview'],
    ['POST', '/api/admin/import'],
    ['POST', '/api/admin/users/import'],
    ['POST', '/api/admin/exports'],
    ['POST', '/api/ideas/1/translate'],
    ['POST', '/api/portfolio/ask'],
    ['POST', '/api/ideas/1/package/generate'],
    ['POST', '/api/radar/problems/sources/1/run'],
    ['POST', '/api/ideas/1/attachments'],
    ['POST', '/api/ideas/1/handover'],
    ['GET', '/api/admin/audit/verify'],
  ])('%s %s may take long', (method, url) => {
    expect(limitFor(method, url)).toBe(LONG_LIMIT_MS);
  });
  it.each([
    ['GET', '/api/ideas/1/ai', READ_LIMIT_MS],
    ['GET', '/api/admin/exports', READ_LIMIT_MS],
    ['GET', '/api/ideas?q=/ai/', READ_LIMIT_MS],
    ['POST', '/api/ideas', WRITE_LIMIT_MS],
    ['PUT', '/api/admin/settings', WRITE_LIMIT_MS],
  ])('%s %s has the normal limit', (method, url, limit) => {
    expect(limitFor(method, url)).toBe(limit);
  });
});

describe('no usable answer', () => {
  it('names a missing connection instead of the text of the browser', async () => {
    fakeFetch(() => 'offline');
    expect(await api.get('/api/x').catch((e: unknown) => e)).toMatchObject({
      status: 0,
      code: 'NETWORK',
      message: `${t('components.network')} ${t('components.tryAgain')}`,
    });
  });
  it('handles an HTML page of a proxy', async () => {
    fakeFetch(() => ({ status: 502, raw: '<html>Bad Gateway</html>' }));
    expect(await api.get('/api/x').catch((e: unknown) => e)).toMatchObject({
      status: 502,
      code: 'BAD_RESPONSE',
      message: `${t('components.badResponse')} ${t('components.tryAgain')}`,
    });
  });
  it('offers another try only when it can help', () => {
    expect([0, 408, 429, 500, 503].map((s) => canRetry(new ApiError(s, 'x')))).toEqual([true, true, true, true, true]);
    expect([400, 401, 403, 404, 409].map((s) => canRetry(new ApiError(s, 'x')))).toEqual([false, false, false, false, false]);
  });
});

function List({ url = '/api/list' }: { url?: string }) {
  const { data, error } = useLoad<string[]>(url);
  return (
    <>
      <ErrorBox error={error} />
      {data?.map((x) => (
        <p key={x}>{x}</p>
      ))}
    </>
  );
}

describe('load again', () => {
  it('shows the button after a failed load and loads once per click', async () => {
    const calls = fakeFetch((_u, _m, n) => (n === 1 ? 'offline' : { body: ['Idee 1'] }));
    render(<List />);
    await screen.findByRole('alert');
    fireEvent.click(reloadButton()!);
    expect(await screen.findByText('Idee 1')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(calls).toHaveLength(2);
  });

  it('shows no button when loading again cannot help', async () => {
    fakeFetch(() => ({ status: 404, body: { error: 'Nicht gefunden' } }));
    render(<List />);
    expect((await screen.findByRole('alert')).textContent).toBe('Nicht gefunden');
    expect(reloadButton()).toBeNull();
  });

  it('keeps cards without access hidden', () => {
    const { container } = render(<RetryBox error={{ message: 'Kein Zugriff' }} />);
    expect(container.textContent).toBe('');
  });

  it('ignores the time limit of an older request after the page has moved on', async () => {
    vi.useFakeTimers();
    try {
      fakeFetch((url) => (url === '/api/a' ? 'hang' : { body: ['Seite B'] }));
      const view = render(<List url="/api/a" />);
      view.rerender(<List url="/api/b" />);
      await act(() => vi.advanceTimersByTimeAsync(READ_LIMIT_MS));
      expect(screen.getByText('Seite B')).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops the data of another address when loading fails', async () => {
    fakeFetch((url) => (url === '/api/a' ? { body: ['Seite A'] } : 'offline'));
    const view = render(<List url="/api/a" />);
    await screen.findByText('Seite A');
    view.rerender(<List url="/api/b" />);
    await screen.findByRole('alert');
    expect(screen.queryByText('Seite A')).toBeNull();
  });
});

function Form() {
  const [title, setTitle] = useState('');
  const { error, run } = useAction();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => api.post('/api/ideas', { title }))) setTitle('');
      }}
    >
      <ErrorBox error={error} />
      <input aria-label="Titel" value={title} onChange={(e) => setTitle(e.target.value)} />
      <button>Senden</button>
    </form>
  );
}

describe('forms and session', () => {
  it('keeps the input after a failed writing request and offers no "load again"', async () => {
    const calls = fakeFetch(() => 'offline');
    render(<Form />);
    fireEvent.change(screen.getByLabelText('Titel'), { target: { value: 'Meine Idee' } });
    fireEvent.click(screen.getByRole('button', { name: 'Senden' }));
    expect((await screen.findByRole('alert')).textContent).toContain(t('components.writeUnclear'));
    expect((screen.getByLabelText('Titel') as HTMLInputElement).value).toBe('Meine Idee');
    expect(reloadButton()).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('does not treat a missing answer as logged out', async () => {
    let online = false;
    fakeFetch(() => (online ? { status: 401, body: { error: 'Bitte anmelden' } } : 'offline'));
    window.history.pushState({}, '', '/ideen');
    render(
      <MemoryRouter initialEntries={['/ideen']}>
        <App />
      </MemoryRouter>,
    );
    await screen.findByRole('alert');
    expect(document.querySelector('input[type="password"]')).toBeNull();
    online = true;
    fireEvent.click(reloadButton()!);
    // Really logged out (401): now the login page.
    await waitFor(() => expect(document.querySelector('input[type="password"]')).not.toBeNull());
  });

  it('shows no empty form when a draft could not be loaded', async () => {
    let online = false;
    const draft = {
      status: 'draft',
      title: 'Mein Entwurf',
      problem: 'Problem',
      solution: '',
      benefit: '',
      topic: null,
      ideaType: 'internal',
      ideaKind: 'idea',
      confidential: false,
      anonymous: false,
      challenge: null,
    };
    fakeFetch((url) => (url === '/api/ideas/d1' ? (online ? { body: draft } : 'offline') : { body: [] }));
    render(
      <Shell at="/einreichen/d1">
        <Routes>
          <Route path="/einreichen/:id" element={<Submit />} />
        </Routes>
      </Shell>,
    );
    await screen.findByRole('alert');
    expect(document.querySelector('form')).toBeNull();
    online = true;
    fireEvent.click(reloadButton()!);
    expect(await screen.findByDisplayValue('Mein Entwurf')).toBeTruthy();
  });

  it('does not offer default notification settings when the stored ones could not be loaded', async () => {
    fakeFetch((url) => (url === '/api/me/preferences' ? 'offline' : url === '/api/me/chat' ? { status: 403, body: { error: 'x' } } : { body: [] }));
    render(
      <Shell at="/konto?bereich=benachrichtigungen">
        <Account />
      </Shell>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: /Benachrichtigungen/ }));
    await waitFor(() => expect(reloadButton()).not.toBeNull());
    expect(document.querySelector('[aria-labelledby="h-prefs"] form')).toBeNull();
  });
});
