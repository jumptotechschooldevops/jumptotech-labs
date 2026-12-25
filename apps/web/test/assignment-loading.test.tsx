import { StrictMode } from 'react';
import { cleanup, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { request } from '../src/lib/api';
import Assignments from '../src/pages/Assignments';

vi.mock('../src/lib/api', () => ({ API_URL: '', request: vi.fn(() => new Promise(() => {})) }));

it('does not start a second pending assignment fetch on StrictMode effect replay', () => {
  try {
    render(<StrictMode><Assignments /></StrictMode>);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    cleanup();
  }
});
