import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { Coach } from '../src/ai/SubmitAssist';
import { mockFetch } from './setup';

// The coach keeps what the person typed when the answer fails (state coverage, review 12/2026)
// and shows the obvious solution with alternatives of different kinds.

const empty = { title: '', problem: '', solution: '', benefit: '' };
const turn = {
  reply: 'Was ist das Problem?',
  asks: 'problem',
  obvious: null,
  options: [],
  fields: { title: null, problem: null, solution: null, benefit: null },
  done: false,
  boundary: [],
};

beforeAll(() => {
  // jsdom has no layout; the coach scrolls the newest message into view.
  Element.prototype.scrollIntoView = () => undefined;
});

describe('Coach', () => {
  it('puts the answer back into the field when the request fails', async () => {
    let n = 0;
    mockFetch({ '/api/ai/coach': () => (n++ === 0 ? { body: turn } : { status: 409, body: { error: 'Modell nicht erreichbar.' } }) });
    render(<Coach fields={empty} confidential={false} onFields={() => undefined} onTranscript={() => undefined} onClose={() => undefined} />);
    await screen.findByText('Was ist das Problem?');
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Anträge bleiben liegen.' } });
    fireEvent.submit(box.closest('form')!);
    await screen.findByText('Modell nicht erreichbar.');
    await waitFor(() => expect(box.value).toBe('Anträge bleiben liegen.'));
  });

  it('shows the obvious solution and labels the safe alternative', async () => {
    mockFetch({
      '/api/ai/coach': {
        body: {
          ...turn,
          reply: 'Naheliegend wäre ein Formular. Was ist bei euch anders?',
          obvious: 'Ein Formular.',
          options: [
            { kind: 'process', text: 'Sichere Variante: Freigaben bündeln.', safe: true },
            { kind: 'omit', text: 'Zweite Unterschrift streichen.', safe: false },
          ],
        },
      },
    });
    render(<Coach fields={empty} confidential={false} onFields={() => undefined} onTranscript={() => undefined} onClose={() => undefined} />);
    expect(await screen.findByText(/Ein Formular\./)).toBeTruthy();
    expect(screen.getByText(/Sichere Variante: Freigaben bündeln\./).textContent).toMatch(/sichere Variante/);
  });
});
