import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Assignments from '../src/pages/Assignments';
import { request } from '../src/lib/api';

vi.mock('../src/lib/api', () => ({ request: vi.fn(), API_URL: '' }));
afterEach(cleanup);

const labs = ['CYB-056', 'CYB-057', 'CYB-058'];
function dashboard(passed: string[], cyberMaterials = false) {
  const technical = passed.map((lab, i) => ({ lab, checks: 7, citations: ['match', 'review', 'missing'][i] }));
  const work = {
    student: 'synthetic', passed: labs, due: 20000, attempts: 1, pending: true, eligible: true,
    status: 'Submitted', score: 100, version: 2, submitted: 2000, complete: false,
    history: [{ kind: 'submit', time: 2000, passed, technical, text: 'Synthetic evidence' }],
  };
  vi.mocked(request).mockResolvedValueOnce({
    staff: true, cyberMaterials, students: [{ id: 'synthetic', name: 'Demo' }], groups: [], now: 3000,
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

it('shows only the four authenticated material links when private storage is enabled', async () => {
  dashboard(labs, true);
  fireEvent.click(await screen.findByText('Cybersecurity · instructor materials'));
  const links = document.querySelectorAll('a[href^="/api/admin/cyber-materials/"]');
  expect(Array.from(links, link => link.getAttribute('href')?.split('/').pop()))
    .toEqual(['first', 'guide', 'rubric', 'debrief']);
  expect(document.querySelector('a[href*="/docs/"]')).toBeNull();
});

it('offers a grading mode compatible with every selected Cybersecurity lab', async () => {
  vi.mocked(request).mockResolvedValueOnce({
    staff: true, students: [], groups: [], tasks: [], now: 3000,
    labs: [
      { id: 'CYB-007', track: 'cybersecurity', title: 'SSH review', auto: true, gradingMode: 'automatic' },
      { id: 'CYB-005', track: 'cybersecurity', title: 'Account review', auto: false, gradingMode: 'instructor_review' },
    ],
  });
  render(<Assignments />);
  fireEvent.click(await screen.findByRole('button', { name: 'Create Assignment' }));
  fireEvent.click(screen.getByRole('checkbox', { name: /CYB-007/ }));
  expect(screen.getByRole('option', { name: 'Recommended (Automatic)' })).toBeTruthy();
  expect((screen.getByRole('option', { name: 'Automatic' }) as HTMLOptionElement).disabled).toBe(false);
  fireEvent.click(screen.getByRole('checkbox', { name: /CYB-005/ }));
  expect(screen.getByRole('option', { name: 'Recommended (Instructor)' })).toBeTruthy();
  expect((screen.getByRole('option', { name: 'Automatic' }) as HTMLOptionElement).disabled).toBe(true);
  expect((screen.getByRole('option', { name: 'Hybrid' }) as HTMLOptionElement).disabled).toBe(true);
});
