import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Assignments from '../src/pages/Assignments';
import { request } from '../src/lib/api';

vi.mock('../src/lib/api', () => ({ request: vi.fn() }));
afterEach(cleanup);

const labs = ['CYB-056', 'CYB-057', 'CYB-058'];
function dashboard(passed: string[]) {
  const technical = passed.map((lab, i) => ({ lab, checks: 7, citations: ['match', 'review', 'missing'][i] }));
  const work = {
    student: 'synthetic', passed: labs, due: 20000, attempts: 1, pending: true, eligible: true,
    status: 'Submitted', score: 100, version: 2, submitted: 2000, complete: false,
    history: [{ kind: 'submit', time: 2000, passed, technical, text: 'Synthetic evidence' }],
  };
  vi.mocked(request).mockResolvedValueOnce({
    staff: true, students: [{ id: 'synthetic', name: 'Demo' }], groups: [], now: 3000,
    labs: labs.map(id => ({ id, track: 'cybersecurity', title: id, auto: false })),
    tasks: [{ id: 'exercise', title: 'Interview', mode: 'Hybrid', labs, pass: 80, published: true, work: [work] }],
  });
  render(<Assignments />);
}

it('shows the instructor what was matched and what requires judgment', async () => {
  dashboard(labs);
  fireEvent.click(await screen.findByText(/Demo · Individual · Interview/));
  fireEvent.click(screen.getByText(/21 checks passed/));
  expect(screen.getByText(/cited IDs match/)).toBeTruthy();
  expect(screen.getByText(/reconcile citations/)).toBeTruthy();
  expect(screen.getByText(/check citations manually/)).toBeTruthy();
  expect(screen.getByText(/Require a live defense/)).toBeTruthy();
  expect(screen.getByText('Approve completion')).toBeTruthy();
  expect(screen.queryByText('Override grade')).toBeNull();
});

it('later passes cannot unlock approval for an incomplete submission', async () => {
  dashboard(labs.slice(1));
  fireEvent.click(await screen.findByText(/Demo · Individual · Interview/));
  expect(screen.getByText(/Technical evidence is missing/)).toBeTruthy();
  expect(screen.queryByText('Approve completion')).toBeNull();
});
