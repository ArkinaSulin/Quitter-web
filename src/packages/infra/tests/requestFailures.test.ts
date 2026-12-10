import { describe, it, expect } from 'vitest';
import {
  isCountableRequest,
  requestPath,
  requestFailureSummary,
  resetRequestFailures,
} from '@/packages/infra/lib/requestFailures';

describe('requestFailures helpers', () => {
  it('groups by pathname and drops the query string', () => {
    expect(requestPath('https://abc.supabase.co/rest/v1/units?select=*')).toBe('/rest/v1/units');
  });

  it('falls back to the raw string for a relative or malformed URL', () => {
    expect(requestPath('/rest/v1/units')).toBe('/rest/v1/units');
    expect(requestPath('not a url')).toBe('not a url');
  });

  it('counts only same-origin http(s) requests', () => {
    expect(isCountableRequest('https://abc.supabase.co/rest/v1/units', 'https://abc.supabase.co')).toBe(true);
    expect(isCountableRequest('https://other.example/rest/v1/units', 'https://abc.supabase.co')).toBe(false);
    expect(isCountableRequest('blob:https://abc.supabase.co/x', 'https://abc.supabase.co')).toBe(false);
  });

  it('starts empty after a reset', () => {
    resetRequestFailures();
    expect(requestFailureSummary()).toEqual([]);
  });
});
