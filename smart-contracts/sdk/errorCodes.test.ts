/**
 * Tests for the ContractError SDK mapping.
 *
 * Key invariants checked:
 *  - Every numeric code in the lookup table is unique.
 *  - Every code maps to a non-empty message and a known contract range.
 *  - Helper functions return the expected values.
 */

import {
  CONTRACT_ERROR_CODES,
  contractErrorMessage,
  contractErrorSource,
  getContractError,
  getContractErrors,
} from './errorCodes';

describe('CONTRACT_ERROR_CODES uniqueness', () => {
  it('has no duplicate numeric codes', () => {
    const codes = Object.keys(CONTRACT_ERROR_CODES).map(Number);
    const unique = new Set(codes);
    expect(unique.size).toBe(codes.length);
  });

  it('has no duplicate variant names', () => {
    const names = Object.values(CONTRACT_ERROR_CODES).map((e) => e.name);
    const unique = new Set(names);
    expect(unique.size).toBe(names.length);
  });
});

describe('CONTRACT_ERROR_CODES range invariants', () => {
  const rangeFor = (code: number): string => {
    if (code >= 100 && code <= 199) return 'agent_registry';
    if (code >= 200 && code <= 299) return 'payment_escrow';
    if (code >= 300 && code <= 399) return 'task_store';
    if (code >= 400 && code <= 499) return 'agent_governance';
    if (code >= 500 && code <= 599) return 'dispute_resolution';
    if (code >= 600 && code <= 699) return 'reputation';
    if (code >= 700 && code <= 799) return 'oracle_manager';
    if (code >= 800 && code <= 899) return 'common';
    return 'unknown';
  };

  it('every code falls in its declared contract range', () => {
    for (const [rawCode, info] of Object.entries(CONTRACT_ERROR_CODES)) {
      const code = Number(rawCode);
      const expectedContract = rangeFor(code);
      expect(info.contract).toBe(expectedContract);
    }
  });

  it('every entry has a non-empty message', () => {
    for (const info of Object.values(CONTRACT_ERROR_CODES)) {
      expect(info.message.length).toBeGreaterThan(0);
    }
  });

  it('every entry has a non-empty name', () => {
    for (const info of Object.values(CONTRACT_ERROR_CODES)) {
      expect(info.name.length).toBeGreaterThan(0);
    }
  });
});

describe('getContractError', () => {
  it('returns correct info for a known code', () => {
    const info = getContractError(307);
    expect(info).toBeDefined();
    expect(info!.name).toBe('TaskInvalidStatusTransition');
    expect(info!.contract).toBe('task_store');
  });

  it('returns undefined for an unknown code', () => {
    expect(getContractError(9999)).toBeUndefined();
  });
});

describe('contractErrorMessage', () => {
  it('returns message for known code', () => {
    expect(contractErrorMessage(100)).toBe('Agent is not registered.');
  });

  it('returns fallback for unknown code', () => {
    expect(contractErrorMessage(9999)).toBe('Unknown contract error (9999)');
  });
});

describe('contractErrorSource', () => {
  it('returns correct contract for task_store code', () => {
    expect(contractErrorSource(300)).toBe('task_store');
  });

  it('returns unknown for unrecognized code', () => {
    expect(contractErrorSource(9999)).toBe('unknown');
  });
});

describe('getContractErrors', () => {
  it('returns all task_store errors', () => {
    const errors = getContractErrors('task_store');
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.every((e) => e.contract === 'task_store')).toBe(true);
    expect(errors.every((e) => e.code >= 300 && e.code <= 399)).toBe(true);
  });

  it('returns empty array for unknown contract', () => {
    expect(getContractErrors('nonexistent')).toEqual([]);
  });
});
